"""Convierte el clasificador de copas vivas o muertas de DeepForest a ONNX, con pesos de 16 bits.

    curl -LO https://huggingface.co/weecology/cropmodel-deadtrees/resolve/main/model.safetensors
    pip install numpy onnx
    python herramientas/convertir_vivos.py model.safetensors modelos/vivos.onnx

Es una ResNet-50. Entrada: recortes RGB de 0 a 1, [n, 3, 224, 224]; la normalización va dentro. Salida p: [viva, muerta].
"""
import json
import struct
import sys

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper


def leer(ruta):
    b = open(ruta, 'rb').read()
    n = struct.unpack('<Q', b[:8])[0]
    cab = json.loads(b[8:8 + n])
    cab.pop('__metadata__', None)
    return {k.removeprefix('model.'): np.frombuffer(b, np.float32, int(np.prod(v['shape'])), 8 + n + v['data_offsets'][0]).reshape(v['shape'])
            for k, v in cab.items() if v['dtype'] == 'F32'}


def convertir(origen, destino):
    pesos, nodos, inic = leer(origen), [], []

    def ini(nombre, a):  # se guarda en 16 bits y se pasa a 32 al cargar
        inic.append(numpy_helper.from_array(np.ascontiguousarray(a, np.float16), nombre + '_16'))
        nodos.append(helper.make_node('Cast', [nombre + '_16'], [nombre], to=TensorProto.FLOAT))
        return nombre

    def conv(x, k, paso, borde):
        w = pesos.pop(k + '.weight')
        nodos.append(helper.make_node('Conv', [x, ini(k, w)], [k + '_o'], kernel_shape=w.shape[2:], strides=[paso] * 2, pads=[borde] * 4))
        return k + '_o'

    def bn(x, k):  # se vuelve una escala fija: evita perder las varianzas chicas al pasar a 16 bits
        g, b, m, v = (pesos.pop(f'{k}.{q}') for q in ('weight', 'bias', 'running_mean', 'running_var'))
        s = g / np.sqrt(v + 1e-5)
        nodos.append(helper.make_node('Mul', [x, ini(k + '.s', s.reshape(1, -1, 1, 1))], [k + '_m']))
        nodos.append(helper.make_node('Add', [k + '_m', ini(k + '.d', (b - m * s).reshape(1, -1, 1, 1))], [k + '_o']))
        return k + '_o'

    def relu(x):
        nodos.append(helper.make_node('Relu', [x], [x + '_r']))
        return x + '_r'

    nodos.append(helper.make_node('Sub', ['input', ini('media', np.array([.485, .456, .406]).reshape(1, 3, 1, 1))], ['x0']))
    nodos.append(helper.make_node('Div', ['x0', ini('desv', np.array([.229, .224, .225]).reshape(1, 3, 1, 1))], ['x1']))
    x = relu(bn(conv('x1', 'conv1', 2, 3), 'bn1'))
    nodos.append(helper.make_node('MaxPool', [x], ['mp'], kernel_shape=[3, 3], strides=[2, 2], pads=[1] * 4))
    x = 'mp'
    for capa, cuantos in enumerate((3, 4, 6, 3), 1):
        for i in range(cuantos):
            q, paso = f'layer{capa}.{i}.', 2 if capa > 1 and i == 0 else 1
            y = relu(bn(conv(x, q + 'conv1', 1, 0), q + 'bn1'))
            y = relu(bn(conv(y, q + 'conv2', paso, 1), q + 'bn2'))
            y = bn(conv(y, q + 'conv3', 1, 0), q + 'bn3')
            z = bn(conv(x, q + 'downsample.0', paso, 0), q + 'downsample.1') if i == 0 else x
            nodos.append(helper.make_node('Add', [y, z], [q + 'suma']))
            x = relu(q + 'suma')
    nodos.append(helper.make_node('GlobalAveragePool', [x], ['g']))
    nodos.append(helper.make_node('Flatten', ['g'], ['gf']))
    nodos.append(helper.make_node('Gemm', ['gf', ini('fcw', pesos.pop('fc.weight')), ini('fcb', pesos.pop('fc.bias'))], ['lo'], transB=1))
    nodos.append(helper.make_node('Softmax', ['lo'], ['p'], axis=1))
    assert not pesos, f'Pesos sin usar: {list(pesos)}'
    grafo = helper.make_graph(nodos, 'vivos', [helper.make_tensor_value_info('input', TensorProto.FLOAT, ['n', 3, 224, 224])],
                              [helper.make_tensor_value_info('p', TensorProto.FLOAT, ['n', 2])], inic)
    m = helper.make_model(grafo, opset_imports=[helper.make_opsetid('', 17)], ir_version=8)
    onnx.checker.check_model(m)
    onnx.save(m, destino)


if __name__ == '__main__':
    convertir(*sys.argv[1:3])
