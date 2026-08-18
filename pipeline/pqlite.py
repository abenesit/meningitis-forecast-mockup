# -*- coding: utf-8 -*-
"""Minimal pure-Python Parquet reader (thrift compact + snappy), read-only, for AFRO GDB files."""
import struct

# ---------- thrift compact protocol ----------
class TC:
    def __init__(self, buf, pos=0):
        self.b = buf; self.p = pos
    def rb(self):
        v = self.b[self.p]; self.p += 1; return v
    def varint(self):
        r = 0; s = 0
        while True:
            x = self.rb(); r |= (x & 0x7F) << s
            if not x & 0x80: return r
            s += 7
    def zigzag(self):
        n = self.varint(); return (n >> 1) ^ -(n & 1)
    def read_binary(self):
        n = self.varint(); v = self.b[self.p:self.p+n]; self.p += n; return v
    def skip(self, t):
        if t in (1,2): pass
        elif t in (3,4,5,6): self.zigzag()
        elif t == 7: self.p += 8
        elif t == 8: self.read_binary()
        elif t == 9:  # list
            h = self.rb(); et = h & 0x0F; n = h >> 4
            if n == 15: n = self.varint()
            for _ in range(n): self.skip(et)
        elif t == 12: self.skip_struct()
        else: raise ValueError(f"skip type {t}")
    def skip_struct(self):
        last = 0
        while True:
            x = self.rb()
            if x == 0: return
            d = x >> 4; t = x & 0x0F
            last = last + d if d else self.zigzag()
            if t == 1 or t == 2: continue
            self.skip(t)

def parse_struct(tc, handlers):
    """handlers: {field_id: fn(tc, type)} ; returns dict of results set by handlers"""
    out = {}
    last = 0
    while True:
        x = tc.rb()
        if x == 0: return out
        d = x >> 4; t = x & 0x0F
        fid = last + d if d else tc.zigzag()
        last = fid
        if fid in handlers:
            out[fid] = handlers[fid](tc, t)
        else:
            if t in (1,2): pass
            else: tc.skip(t)

def r_i(tc, t):
    if t in (1,2): return t == 1
    return tc.zigzag()
def r_s(tc, t): return tc.read_binary().decode('utf-8', 'replace')
def r_b(tc, t): return tc.read_binary()
def r_list(fn):
    def h(tc, t):
        hd = tc.rb(); et = hd & 0x0F; n = hd >> 4
        if n == 15: n = tc.varint()
        return [fn(tc, et) for _ in range(n)]
    return h
def r_struct(handlers):
    def h(tc, t): return parse_struct(tc, handlers)
    return h

SCHEMA_EL = {1: r_i, 3: r_i, 4: r_s, 5: r_i}                      # type, repetition, name, num_children
COL_META  = {1: r_i, 3: r_list(r_s), 4: r_i, 5: r_i,               # type, path, codec, num_values
             9: r_i, 11: r_i, 7: r_i}                              # data_page_off, dict_page_off, comp_size
COL_CHUNK = {3: r_struct(COL_META)}
ROW_GROUP = {1: r_list(r_struct(COL_CHUNK)), 3: r_i}
FILE_META = {2: r_list(r_struct(SCHEMA_EL)), 3: r_i, 4: r_list(r_struct(ROW_GROUP))}
PAGE_DATA = {1: r_i, 2: r_i}                                       # num_values, encoding
PAGE_DATA2= {1: r_i, 2: r_i, 3: r_i, 4: r_i, 5: r_i, 6: r_i, 7: r_i}
PAGE_HDR  = {1: r_i, 2: r_i, 3: r_i, 5: r_struct(PAGE_DATA),
             7: r_struct(PAGE_DATA), 8: r_struct(PAGE_DATA2)}

# ---------- snappy ----------
def snappy_decompress(src):
    p = 0; length = 0; s = 0
    while True:
        x = src[p]; p += 1; length |= (x & 0x7F) << s
        if not x & 0x80: break
        s += 7
    out = bytearray()
    n = len(src)
    while p < n:
        tag = src[p]; p += 1
        typ = tag & 3
        if typ == 0:  # literal
            ln = (tag >> 2) + 1
            if ln > 60:
                nb = ln - 60
                ln = int.from_bytes(src[p:p+nb], 'little') + 1
                p += nb
            out += src[p:p+ln]; p += ln
        else:
            if typ == 1:
                ln = ((tag >> 2) & 7) + 4
                off = ((tag >> 5) << 8) | src[p]; p += 1
            elif typ == 2:
                ln = (tag >> 2) + 1
                off = int.from_bytes(src[p:p+2], 'little'); p += 2
            else:
                ln = (tag >> 2) + 1
                off = int.from_bytes(src[p:p+4], 'little'); p += 4
            st = len(out) - off
            for i in range(ln): out.append(out[st + i])
    assert len(out) == length, (len(out), length)
    return bytes(out)

# ---------- RLE / bit-packed hybrid ----------
def rle_bp(buf, bit_width, count):
    vals = []
    p = 0
    mask = (1 << bit_width) - 1
    while len(vals) < count and p < len(buf):
        h = 0; s = 0
        while True:
            x = buf[p]; p += 1; h |= (x & 0x7F) << s
            if not x & 0x80: break
            s += 7
        if h & 1:  # bit-packed run
            groups = h >> 1
            nbytes = groups * bit_width
            chunk = buf[p:p+nbytes]; p += nbytes
            bitpos = 0
            for _ in range(groups * 8):
                if len(vals) >= count: break
                byte_i = bitpos >> 3; sh = bitpos & 7
                v = 0; got = 0; bi = byte_i
                while got < bit_width:
                    v |= (chunk[bi] >> sh) << got
                    got += 8 - sh; sh = 0; bi += 1
                vals.append(v & mask)
                bitpos += bit_width
        else:      # rle run
            run = h >> 1
            nb = (bit_width + 7) // 8
            v = int.from_bytes(buf[p:p+nb], 'little'); p += nb
            vals.extend([v] * run)
    return vals[:count]

# ---------- column reader ----------
def read_column(data, meta, num_rows):
    """Returns list of python values (None for nulls). Supports BYTE_ARRAY, DOUBLE, INT64, INT32."""
    ptype = meta[1]; codec = meta.get(4, 0)
    start = meta.get(11, meta[9])  # dict page first if present
    tc = TC(data, start)
    dictionary = None
    values = []
    nread = 0
    while nread < num_rows:
        ph = parse_struct(tc, PAGE_HDR)
        ptype_page = ph[1]; usz = ph[2]; csz = ph[3]
        raw = data[tc.p:tc.p+csz]; tc.p += csz
        if codec == 1: raw = snappy_decompress(raw)
        elif codec == 0: pass
        else: raise ValueError(f"codec {codec} unsupported")
        assert len(raw) == usz
        if ptype_page == 2:  # dictionary page
            dictionary = decode_plain(raw, ptype, ph[7][1])
            continue
        if ptype_page == 0:  # data page v1
            info = ph[5]; nvals = info[1]; enc = info[2]
            q = 0
            # def levels (optional col, max=1): RLE with 4-byte length prefix
            ln = int.from_bytes(raw[q:q+4], 'little'); q += 4
            defs = rle_bp(raw[q:q+ln], 1, nvals); q += ln
            body = raw[q:]
        elif ptype_page == 3:  # data page v2
            info = ph[8]; nvals = info[1]
            enc = info[4]; dl = info[5]; rl = info[6]
            defs = rle_bp(raw[rl:rl+dl], 1, nvals) if dl else [1]*nvals
            body = raw[rl+dl:]
            if not info.get(7, True) and codec == 1:
                pass  # v2 levels uncompressed handled above; body already decompressed with page
        else:
            raise ValueError("page type")
        npresent = sum(defs)
        if enc in (3, 8):  # PLAIN_DICTIONARY / RLE_DICTIONARY
            bw = body[0]
            idx = rle_bp(body[1:], bw, npresent)
            present = [dictionary[i] for i in idx]
        elif enc == 0:
            present = decode_plain(body, ptype, npresent)
        else:
            raise ValueError(f"encoding {enc}")
        it = iter(present)
        for d in defs:
            values.append(next(it) if d else None)
        nread += nvals
    return values

def decode_plain(buf, ptype, n):
    out = []; p = 0
    if ptype == 6:   # BYTE_ARRAY
        for _ in range(n):
            ln = int.from_bytes(buf[p:p+4], 'little'); p += 4
            out.append(buf[p:p+ln]); p += ln
    elif ptype == 5: # DOUBLE
        out = list(struct.unpack_from(f'<{n}d', buf, 0))
    elif ptype == 2: # INT64... (parquet: 1=INT32,2=INT64,5=DOUBLE? actually 1=INT32,2=INT64,4=FLOAT,5=DOUBLE)
        out = list(struct.unpack_from(f'<{n}q', buf, 0))
    elif ptype == 1:
        out = list(struct.unpack_from(f'<{n}i', buf, 0))
    elif ptype == 4:
        out = list(struct.unpack_from(f'<{n}f', buf, 0))
    else:
        raise ValueError(f"ptype {ptype}")
    return out

def open_parquet(path):
    data = open(path, 'rb').read()
    flen = struct.unpack('<I', data[-8:-4])[0]
    tc = TC(data, len(data) - 8 - flen)
    meta = parse_struct(tc, FILE_META)
    schema = meta[2]
    names = [s.get(4) for s in schema[1:]]  # skip root
    return data, meta, names

def read_table(path, wanted):
    data, meta, names = open_parquet(path)
    total = meta[3]
    cols = {w: [] for w in wanted}
    for rg in meta[4]:
        nrows = rg[3]
        for cc in rg[1]:
            cm = cc[3]
            name = cm[3][-1] if isinstance(cm[3], list) else cm[3]
            if name in wanted:
                cols[name].extend(read_column(data, cm, nrows))
    for w in wanted:
        assert len(cols[w]) == total, (w, len(cols[w]), total)
    return cols, total, names
