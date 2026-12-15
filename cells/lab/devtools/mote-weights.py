"""
Mote: NeDO's pretrained weights, from the checkpoint as published to the file the page loads.

The checkpoint (checkpoints/2026-12-05.pt in github.com/zhojyu/nedo, Apache-2.0) is a PyTorch zip: a pickle naming
each tensor, and each tensor's bytes in its own file. This reads it without PyTorch (the pickle's only callables are
answered by stand-ins, so it runs no code from the file) and writes the tensors as float32, in the order
client/mote/nedo.ts reads them:

    'NEDO' · u32 version (1) · u32 count of floats · the floats, little-endian

    python3 -I cells/lab/devtools/mote-weights.py path/to/2026-12-05.pt cells/lab/static/mote/nedo.bin
"""
import collections, pickle, struct, sys, zipfile
from array import array

ORDER = [
    ('input_encoder.0', (96, 9)), ('input_encoder.2', (96, 96)),
    ('blocks.0.norm1', (96,)), ('blocks.0.projection', (96, 96)), ('blocks.0.norm2', (96,)),
    ('blocks.0.mlp.0', (384, 96)), ('blocks.0.mlp.2', (96, 384)),
    ('output_norm', (96,)),
    ('direction_head.0', (96, 96)), ('direction_head.2', (3, 96)),
    ('scale_head.0', (96, 96)), ('scale_head.2', (3, 96)),
]

def load(path):
    z = zipfile.ZipFile(path)
    root = [n for n in z.namelist() if n.endswith('data.pkl')][0][: -len('data.pkl')]

    class Named:
        def __init__(self, module, name): self.name = name
        def __call__(self, *a, **k): return (self.name, a)

    def rebuild(storage, offset, size, stride, *rest):
        return ('tensor', storage, offset, tuple(size), tuple(stride))

    class Unpickler(pickle.Unpickler):
        def find_class(self, module, name):
            if name == '_rebuild_tensor_v2':
                return rebuild
            if module == 'collections' and name == 'OrderedDict':
                return collections.OrderedDict
            if module.startswith('torch'):
                return Named(module, name)
            raise pickle.UnpicklingError(f'refused {module}.{name}')

        def persistent_load(self, pid):
            return pid  # ('storage', dtype, key, location, numel)

    state = Unpickler(z.open(root + 'data.pkl')).load()['network']

    def tensor(name):
        _, storage, offset, size, stride = state[name]
        dtype = storage[1].name
        assert dtype == 'FloatStorage', f'{name}: {dtype}'
        data = array('f'); data.frombytes(z.read(root + 'data/' + storage[2]))
        if sys.byteorder != 'little': data.byteswap()
        n = 1
        for d in size: n *= d
        # (contiguous, row-major, as torch saves a Linear's weight)
        want = tuple(1 if i == len(size) - 1 else size[i + 1] * (1 if i + 2 >= len(size) else size[i + 2]) for i in range(len(size)))
        assert stride == want, f'{name}: stride {stride}'
        return data[offset: offset + n], size

    out = array('f')
    for name, shape in ORDER:
        if name.endswith(('norm1', 'norm2')) or name == 'output_norm':
            parts = [(name + '.weight', shape), (name + '.bias', shape)]
        else:
            parts = [(name + '.weight', shape), (name + '.bias', (shape[0],))]
        for key, want in parts:
            data, size = tensor(key)
            assert size == want, f'{key}: {size} != {want}'
            out.extend(data)
    return out

if __name__ == '__main__':
    floats = load(sys.argv[1])
    with open(sys.argv[2], 'wb') as f:
        f.write(b'NEDO' + struct.pack('<II', 1, len(floats)))
        if sys.byteorder != 'little': floats.byteswap()
        f.write(floats.tobytes())
    print(f'{len(floats)} floats, {4 * len(floats) + 12} bytes')
