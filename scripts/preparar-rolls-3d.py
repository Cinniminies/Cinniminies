# Prepara los rolls escaneados con Scaniverse para el carrusel de la web (rolls-3d.js).
# Cada escaneo trae la mesa, el papel y un "tallo" de basura debajo del roll: se corta a la altura de la base, se sacan
# los restos de papel, se tapan los agujeros (la base y los que dejó el escaneo) con color de masa tostada, se achica
# la malla y se hornea una textura nueva y chica solo con el roll. Si a un roll le falta un pedazo o tiene una cara
# pálida, se arregla según lo que diga ROLLS. El roll queda centrado, apoyado en y = 0 y con 2 de ancho, como lo espera
# rolls-3d.js.
#
# Correr con:
#   blender -b --python scripts/preparar-rolls-3d.py -- "<carpeta con los .glb>" rolls-3d
import bmesh
import bpy
import math
import mathutils
import numpy
import os
import sys

# Escaneo → id del sabor y altura del corte (en metros del escaneo, donde termina la masa y empieza el papel). Si le
# falta un pedazo, `hueco` dice entre qué ángulos está (en grados, vistos desde arriba); si tiene una cara pálida (donde
# tocaba a otro roll en la bandeja), `palido` dice dónde y `dorado` de dónde sacar el tono de la masa horneada. Con
# `estirar`, la pared se estira hasta el piso donde el escaneo no llegó (solo donde hace falta: en otros deja picos).
ROLLS = {
    'Roll de Canela.glb': {'sabor': 'canela', 'corte': 0.177, 'hueco': (183, 237), 'palido': (230, 40), 'dorado': (70, 180),
                           'estirar': True},
    'Roll de ddl.glb': {'sabor': 'dulce', 'corte': 0.168},
    'Roll de oreo.glb': {'sabor': 'oreo', 'corte': 0.173},
    'Roll de Nutella.glb': {'sabor': 'nutella', 'corte': 0.166},
}
RADIO_MAX = 0.07  # lo que queda más lejos del eje es mesa o papel
FRANJA_PAPEL = 0.012  # cuánto por encima del corte se buscan restos de papel
CARAS = 12000
TEXTURA = 1024
CALIDAD_JPG = 82
SECTORES = 90  # para seguir el contorno de la base
RADIO_PARED = 0.034  # radio típico de la pared de un roll en el escaneo
ALTURA_BASE = 0.014  # hasta dónde llegan los picos de papel por encima del corte
ESTIRAR = 0.02  # cuánto de la pared se estira para llegar al piso donde el escaneo no llegó
JUSTO_ARRIBA = 0.015  # la franja de masa limpia arriba del corte, de donde se saca el centro y el color de la base


def importar(ruta):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=ruta)
    obj = next(o for o in bpy.data.objects if o.type == 'MESH')
    obj.data.transform(obj.matrix_world)
    obj.parent = None
    obj.matrix_world = mathutils.Matrix()
    for otro in [o for o in bpy.data.objects if o is not obj]:
        bpy.data.objects.remove(otro)
    return obj


# Los píxeles de la textura del escaneo, leídos una sola vez (copiarlos tarda: son de 8192 px).
def textura_de(obj):
    nodos = obj.data.materials[0].node_tree.nodes
    imagen = next(n for n in nodos if n.type == 'TEX_IMAGE').image
    ancho, alto = imagen.size
    return imagen.pixels[:], ancho, alto


def seleccionar_solo(obj):
    for o in bpy.data.objects:
        o.select_set(o is obj)


def radio(co, centro):
    return math.hypot(co.x - centro.x, co.y - centro.y)


def angulo(co, centro):
    return math.degrees(math.atan2(co.y - centro.y, co.x - centro.x)) % 360


def en_tramo(grados, desde, hasta):
    return (grados - desde) % 360 <= (hasta - desde) % 360


def sector(co, centro):
    angulo = math.atan2(co.y - centro.y, co.x - centro.x) % (2 * math.pi)
    return int(angulo / (2 * math.pi) * SECTORES) % SECTORES


# Color del escaneo en una coordenada UV, en sRGB (como guarda los píxeles una imagen JPG).
def color_en(textura, uv):
    pixeles, ancho, alto = textura
    x = min(ancho - 1, max(0, int(uv.x * ancho)))
    y = min(alto - 1, max(0, int(uv.y * alto)))
    i = (y * ancho + x) * 4
    return pixeles[i:i + 3]


def saturacion(rgb):
    alto, bajo = max(rgb), min(rgb)
    return 0 if alto == 0 else (alto - bajo) / alto


# Separa `elementos` (caras o bordes) en piezas conectadas; `vecinos(e)` da los que se tocan con `e`.
def piezas(elementos, vecinos):
    sueltos = set(elementos)
    while sueltos:
        pila, pieza = [sueltos.pop()], []
        while pila:
            actual = pila.pop()
            pieza.append(actual)
            for vecino in vecinos(actual):
                if vecino in sueltos:
                    sueltos.remove(vecino)
                    pila.append(vecino)
        yield pieza


def pieza_mas_grande(bm):
    mejor = max(piezas(bm.faces, lambda c: (f for e in c.edges for f in e.link_faces)), key=len)
    quedan = set(mejor)
    bmesh.ops.delete(bm, geom=[c for c in bm.faces if c not in quedan], context='FACES')


# Deja solo el roll: corta abajo y alrededor, saca el papel (gris o blanco y poco saturado cerca de la base: el
# glaseado también es blanco, pero está arriba) y se queda con la pieza principal. Devuelve el centro del roll.
def recortar(obj, corte, textura):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    arriba = [v.co for v in bm.verts if v.co.z > corte + JUSTO_ARRIBA]
    centro = sum(arriba, mathutils.Vector()) / len(arriba)
    afuera = [v for v in bm.verts if v.co.z < corte or radio(v.co, centro) > RADIO_MAX]
    bmesh.ops.delete(bm, geom=afuera, context='VERTS')

    capa = bm.loops.layers.uv.active
    papel = []
    for cara in bm.faces:
        if cara.calc_center_median().z > corte + FRANJA_PAPEL:
            continue
        uv = sum((l[capa].uv for l in cara.loops), mathutils.Vector((0, 0))) / len(cara.loops)
        if saturacion(color_en(textura, uv)) < 0.28:
            papel.append(cara)
    bmesh.ops.delete(bm, geom=papel, context='FACES')
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    pieza_mas_grande(bm)
    emparejar_base(bm, centro, corte)
    bm.to_mesh(obj.data)
    bm.free()
    return centro


# El borde de abajo queda con picos de papel que salen para afuera: cada punto de la base se mete hasta la pared de
# masa que tiene justo arriba, en su mismo ángulo.
def emparejar_base(bm, centro, corte):
    paredes = [[] for _ in range(SECTORES)]
    for v in bm.verts:
        if corte + ALTURA_BASE < v.co.z < corte + ALTURA_BASE + 0.01:
            paredes[sector(v.co, centro)].append(radio(v.co, centro))
    pared = [sorted(r)[int(len(r) * 0.9)] if r else None for r in paredes]
    for v in bm.verts:
        if v.co.z >= corte + ALTURA_BASE:
            continue
        tope, actual = pared[sector(v.co, centro)], radio(v.co, centro)
        if tope and actual > tope:
            factor = tope / actual
            v.co.x = centro.x + (v.co.x - centro.x) * factor
            v.co.y = centro.y + (v.co.y - centro.y) * factor


# Radio de la pared a cada altura (de a 1 mm) cerca del ángulo `grados`: el 90 % de los puntos queda adentro.
def perfil_pared(vertices, centro, grados):
    alturas = {}
    for v in vertices:
        if min((angulo(v.co, centro) - grados) % 360, (grados - angulo(v.co, centro)) % 360) < 4:
            alturas.setdefault(round(v.co.z * 1000), []).append(radio(v.co, centro))
    perfil = {z: sorted(r)[int(len(r) * 0.9)] for z, r in alturas.items()}
    return lambda z: perfil[min(perfil, key=lambda clave: abs(clave - z * 1000))]


# Rellena el pedazo que falta entre `desde` y `hasta` grados: cada punto de la pared se lleva hacia afuera hasta el
# radio que tienen los costados a esa misma altura, repartido entre los dos bordes del hueco. La miga de adentro
# (lo que queda muy hundido) no se toca: queda tapada.
def rellenar(obj, centro, desde, hasta):
    vertices = obj.data.vertices
    pared_desde, pared_hasta = perfil_pared(vertices, centro, desde), perfil_pared(vertices, centro, hasta)
    ancho = (hasta - desde) % 360
    for v in vertices:
        grados = angulo(v.co, centro)
        if not en_tramo(grados, desde, hasta) or abs(v.normal.z) > 0.8:  # la cúpula de arriba ya está entera
            continue
        t = ((grados - desde) % 360) / ancho
        objetivo = pared_desde(v.co.z) * (1 - t) + pared_hasta(v.co.z) * t
        actual = radio(v.co, centro)
        if 0.6 * objetivo < actual < objetivo:
            v.co.x = centro.x + (v.co.x - centro.x) * objetivo / actual
            v.co.y = centro.y + (v.co.y - centro.y) * objetivo / actual


# Si se rellenó un hueco, su pared (que tenía miga) se saca de la malla completa y en su lugar va la pared del tramo de
# al lado (`lado` = -1 el de antes del hueco, 1 el de después), reflejada como en un espejo sobre el borde del hueco:
# así se ve masa horneada y, en ese borde, la copia empalma justo con la pared de verdad.
# Devuelve las mallas de donde sale el color.
def fuentes_con_vecina(completa, centro, hueco, lado):
    desde, hasta = hueco
    ancho = (hasta - desde) % 360

    def pared(cara, d, h, inclinacion=0.7):
        medio = cara.calc_center_median()
        en_la_pared = abs(cara.normal.z) < inclinacion and radio(medio, centro) > 0.8 * RADIO_PARED
        return en_la_pared and en_tramo(angulo(medio, centro), d, h)

    def copia_con(caras_que_quedan):
        copia = completa.copy()
        copia.data = completa.data.copy()
        bpy.context.scene.collection.objects.link(copia)
        bm = bmesh.new()
        bm.from_mesh(copia.data)
        bm.normal_update()
        bmesh.ops.delete(bm, geom=[c for c in bm.faces if not caras_que_quedan(c)], context='FACES')
        bm.to_mesh(copia.data)
        bm.free()
        return copia

    sin_hueco = copia_con(lambda c: not pared(c, desde, hasta))
    borde = desde if lado < 0 else hasta
    origen = desde - ancho if lado < 0 else hasta
    # La copia toma un poco más de hombro que lo que se sacó, para que no quede una raya sin color arriba.
    # Solo masa escaneada: la tapa y la pared nueva de la base (material aparte) quedarían como rayas marrones.
    vecina = copia_con(lambda c: c.material_index == 0 and pared(c, origen, origen + ancho, inclinacion=0.85))
    normal = (-math.sin(math.radians(borde)), math.cos(math.radians(borde)), 0)
    espejo = mathutils.Matrix.Scale(-1, 4, normal)
    vecina.data.transform(mathutils.Matrix.Translation(centro) @ espejo @ mathutils.Matrix.Translation(-centro))
    vecina.data.flip_normals()
    return [sin_hueco, vecina]


# Donde el escaneo no llegó hasta abajo (la pared termina más arriba del corte), la tapa dejaría una muesca a la vista:
# los últimos ESTIRAR metros de pared se estiran hasta el piso, así la masa escaneada llega abajo sin agregar nada.
def estirar_base(obj, centro, corte):
    pared = [v for v in obj.data.vertices if radio(v.co, centro) > 0.6 * RADIO_PARED]
    pisos = [None] * SECTORES
    for v in pared:
        s = sector(v.co, centro)
        pisos[s] = v.co.z if pisos[s] is None else min(pisos[s], v.co.z)
    pisos = [corte if z is None else z for z in pisos]

    def piso_en(grados):  # entre los centros de dos sectores, para que no quede un escalón
        f = grados / 360 * SECTORES - 0.5
        i = math.floor(f)
        return pisos[i % SECTORES] * (1 - (f - i)) + pisos[(i + 1) % SECTORES] * (f - i)

    for v in pared:
        piso = piso_en(angulo(v.co, centro))
        tope = piso + ESTIRAR
        if piso > corte + 0.002 and v.co.z < tope:
            v.co.z = max(corte, tope - (tope - v.co.z) * (tope - corte) / ESTIRAR)


# Color de la base: el promedio de la masa justo arriba del corte, más tostado, como la parte que apoya en la bandeja.
def color_base(obj, corte, textura):
    uv = obj.data.uv_layers.active.data
    suma, cuantos = [0, 0, 0], 0
    for cara in obj.data.polygons:
        if not corte + 0.002 < cara.center.z < corte + JUSTO_ARRIBA:
            continue
        rgb = color_en(textura, uv[cara.loop_start].uv)
        if saturacion(rgb) < 0.3:
            continue
        suma = [s + c for s, c in zip(suma, rgb)]
        cuantos += 1
    lineal = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return [0.55 * lineal(s / max(1, cuantos)) for s in suma] + [1]


# Los bordes abiertos que tocan la base, enteros: si se tomaran solo los más bajos, donde el borde sube por el costado
# la tapa quedaría con cuñas sin cerrar.
def bordes_de_abajo(bm, corte):
    abiertos = [e for e in bm.edges if e.is_boundary]
    tramos = piezas(abiertos, lambda borde: (e for v in borde.verts for e in v.link_edges if e.is_boundary))
    return [e for tramo in tramos if min(v.co.z for e in tramo for v in e.verts) < corte + 0.004 for e in tramo]


# Cierra la base con un abanico desde el centro hasta el borde del corte (el borde queda desparejo y con picos, así
# que no sirve rellenarlo como un agujero común) y después los agujeros chicos que dejó el escaneo en los costados.
# Todo lo nuevo va con un material liso aparte.
def tapar(obj, centro, corte, color):
    material = bpy.data.materials.new('base')
    material.use_nodes = True
    material.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = color
    obj.data.materials.append(material)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    medio = bm.verts.new((centro.x, centro.y, corte))
    nuevas = []
    for borde in bordes_de_abajo(bm, corte):
        # Mismo sentido que la cara vecina, para que la tapa mire hacia afuera (abajo).
        a, b = borde.verts
        vuelta = next(l for l in borde.link_faces[0].loops if l.edge is borde)
        if vuelta.vert is a:
            a, b = b, a
        nuevas.append(bm.faces.new((a, b, medio)))
    agujeros = bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=64)['faces']
    nuevas += bmesh.ops.triangulate(bm, faces=agujeros)['faces']
    for cara in nuevas:
        cara.material_index = len(obj.data.materials) - 1
    bm.to_mesh(obj.data)
    bm.free()


# Una copia chica de la malla, con UVs propias y una textura vacía donde hornear el color del escaneo.
def copia_chica(obj, nombre):
    chica = obj.copy()
    chica.data = obj.data.copy()
    bpy.context.scene.collection.objects.link(chica)
    mod = chica.modifiers.new('achicar', 'DECIMATE')
    mod.ratio = min(1, CARAS / len(chica.data.polygons))
    bpy.context.view_layer.objects.active = chica
    bpy.ops.object.modifier_apply(modifier=mod.name)
    while chica.data.uv_layers:
        chica.data.uv_layers.remove(chica.data.uv_layers[0])
    chica.data.uv_layers.new(name='UVMap')
    for cara in chica.data.polygons:
        cara.use_smooth = True
    seleccionar_solo(chica)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(island_margin=0.004, correct_aspect=False)
    bpy.ops.object.mode_set(mode='OBJECT')

    imagen = bpy.data.images.new(nombre, TEXTURA, TEXTURA)
    material = bpy.data.materials.new(nombre)
    material.use_nodes = True
    principal = material.node_tree.nodes['Principled BSDF']
    principal.inputs['Metallic'].default_value = 0
    principal.inputs['Roughness'].default_value = 0.8
    textura = material.node_tree.nodes.new('ShaderNodeTexImage')
    textura.image = imagen
    material.node_tree.links.new(textura.outputs[0], principal.inputs['Base Color'])
    material.node_tree.nodes.active = textura
    chica.data.materials.clear()
    chica.data.materials.append(material)
    return chica


# Para hornear sin luces (el escaneo ya trae las suyas), cada material de la malla completa pasa a emitir su color.
def emitir_color(completa):
    for material in completa.data.materials:
        nodos, enlaces = material.node_tree.nodes, material.node_tree.links
        salida = next(n for n in nodos if n.type == 'OUTPUT_MATERIAL')
        emision = nodos.new('ShaderNodeEmission')
        textura = next((n for n in nodos if n.type == 'TEX_IMAGE'), None)
        if textura:
            enlaces.new(textura.outputs[0], emision.inputs[0])
        else:
            emision.inputs[0].default_value = nodos['Principled BSDF'].inputs['Base Color'].default_value
        enlaces.new(emision.outputs[0], salida.inputs[0])


def imagen_de(chica):
    return next(n for n in chica.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE').image


def pixeles(imagen):
    valores = numpy.empty(len(imagen.pixels), dtype=numpy.float32)
    imagen.pixels.foreach_get(valores)
    return valores


# Hornea en la textura de la chica el color de `fuentes` (o, sin fuentes, lo que emite la chica misma) y devuelve
# los píxeles. Las fuentes se borran después.
def hornear(chica, fuentes=()):
    escena = bpy.context.scene
    escena.render.engine = 'CYCLES'
    escena.cycles.samples = 4
    escena.render.bake.margin = 8
    seleccionar_solo(chica)
    for fuente in fuentes:
        fuente.select_set(True)
    bpy.context.view_layer.objects.active = chica
    bpy.ops.object.bake(type='EMIT', use_selected_to_active=bool(fuentes), cage_extrusion=0.004, max_ray_distance=0.012)
    for fuente in fuentes:
        bpy.data.objects.remove(fuente)
    return pixeles(imagen_de(chica))


def paso_suave(x):
    x = min(1, max(0, x))
    return x * x * (3 - 2 * x)


# Cuánto pesa la pared copiada de después del hueco en cada vértice: 0 en casi todo el hueco y 1 en su último 10 %,
# con un paso suave. Así cada borde del relleno sigue a la pared que tiene al lado y no queda un corte; la de antes
# manda porque la de después suele ser la cara pálida donde el roll tocaba a otro en la bandeja.
def pesos_hueco(chica, centro, hueco):
    desde, hasta = hueco
    ancho = (hasta - desde) % 360
    pesos = []
    for v in chica.data.vertices:
        t = ((angulo(v.co, centro) - desde) % 360) / ancho
        pesos.append(0 if t > 1 else paso_suave((t - 0.9) / 0.1))
    return pesos


# 1 en la pared (no en el glaseado de arriba) entre `desde` y `hasta` grados, bajando suave en los últimos 20°.
def pesos_pared(chica, centro, desde, hasta):
    ancho = (hasta - desde) % 360
    pesos = []
    for v in chica.data.vertices:
        adentro = (angulo(v.co, centro) - desde) % 360
        borde = 0 if adentro > ancho else paso_suave(min(adentro, ancho - adentro) / 20)
        pesos.append(borde * paso_suave((0.7 - abs(v.normal.z)) / 0.3))
    return pesos


# Hornea `pesos` (uno por vértice, de 0 a 1) como una imagen del tamaño de la textura y devuelve sus píxeles.
def hornear_mascara(chica, pesos):
    capa = chica.data.color_attributes.new('peso', 'FLOAT_COLOR', 'POINT')
    for i, peso in enumerate(pesos):
        capa.data[i].color = (peso, peso, peso, 1)
    nodos, enlaces = chica.data.materials[0].node_tree.nodes, chica.data.materials[0].node_tree.links
    salida = next(n for n in nodos if n.type == 'OUTPUT_MATERIAL')
    principal = salida.inputs[0].links[0].from_node
    atributo, emision = nodos.new('ShaderNodeAttribute'), nodos.new('ShaderNodeEmission')
    atributo.attribute_name = 'peso'
    enlaces.new(atributo.outputs['Color'], emision.inputs[0])
    enlaces.new(emision.outputs[0], salida.inputs[0])
    mascara = hornear(chica)
    enlaces.new(principal.outputs[0], salida.inputs[0])
    for nodo in (atributo, emision):
        nodos.remove(nodo)
    chica.data.color_attributes.remove(capa)
    return mascara


# La cara pálida toma el tono de la masa dorada: cada canal se multiplica por lo que le falta en promedio (un poco
# menos, para que no quede más tostada que el resto), así no pierde su textura. `pixeles` son RGBA seguidos, como los da Blender.
def dorar(pixeles, palido, dorado):
    rgba = pixeles.reshape(-1, 4)
    promedio = lambda mascara: rgba[mascara.reshape(-1, 4)[:, 0] > 0.9, :3].mean(axis=0)
    ganancia = 1 + 0.85 * (promedio(dorado) / promedio(palido) - 1)
    peso = palido.reshape(-1, 4)[:, :1]
    rgba[:, :3] = numpy.clip(rgba[:, :3] * (1 + (ganancia - 1) * peso), 0, 1)
    return rgba.reshape(-1)


# El color final de la chica: el del escaneo; si hubo un hueco, la mezcla de las dos paredes vecinas copiadas; y si
# tenía una cara pálida, dorada como el resto.
def colorear(completa, chica, centro, hueco=None, palido=None, dorado=None):
    emitir_color(completa)
    if not hueco:
        color = hornear(chica, [completa])
    else:
        antes = hornear(chica, fuentes_con_vecina(completa, centro, hueco, -1))
        despues = hornear(chica, fuentes_con_vecina(completa, centro, hueco, 1))
        bpy.data.objects.remove(completa)
        peso = hornear_mascara(chica, pesos_hueco(chica, centro, hueco))
        # Donde una copia no llegó (el rayo no encontró nada y quedó negro), manda la otra.
        sin_antes = numpy.repeat(antes.reshape(-1, 4)[:, :3].sum(axis=1) < 0.01, 4)
        sin_despues = numpy.repeat(despues.reshape(-1, 4)[:, :3].sum(axis=1) < 0.01, 4)
        peso = numpy.where(sin_antes, 1, numpy.where(sin_despues, 0, peso))
        color = antes * (1 - peso) + despues * peso
    if palido:
        color = dorar(color, hornear_mascara(chica, pesos_pared(chica, centro, *palido)),
                      hornear_mascara(chica, pesos_pared(chica, centro, *dorado)))
    imagen_de(chica).pixels.foreach_set(color)


# Centrado, apoyado en el piso y con 2 de ancho (el 95 % del radio, para que una miga suelta no lo achique).
def acomodar(obj, centro, corte):
    radios = sorted(radio(v.co, centro) for v in obj.data.vertices)
    escala = 1 / radios[int(len(radios) * 0.95)]
    obj.data.transform(mathutils.Matrix.Scale(escala, 4) @ mathutils.Matrix.Translation((-centro.x, -centro.y, -corte)))


def exportar(obj, ruta):
    seleccionar_solo(obj)
    bpy.ops.export_scene.gltf(
        filepath=ruta,
        use_selection=True,
        export_format='GLB',
        export_image_format='JPEG',
        export_jpeg_quality=CALIDAD_JPG,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_yup=True,
    )


def preparar(origen, destino, archivo, sabor, corte, hueco=None, palido=None, dorado=None, estirar=False):
    completa = importar(os.path.join(origen, archivo))
    textura = textura_de(completa)
    centro = recortar(completa, corte, textura)
    if hueco:
        rellenar(completa, centro, *hueco)
    if estirar:
        estirar_base(completa, centro, corte)
    tapar(completa, centro, corte, color_base(completa, corte, textura))
    chica = copia_chica(completa, sabor)
    colorear(completa, chica, centro, hueco, palido, dorado)
    acomodar(chica, centro, corte)
    exportar(chica, os.path.join(destino, f'{sabor}.glb'))
    print(f'{sabor}: {len(chica.data.vertices)} vértices, {len(chica.data.polygons)} caras')


def main():
    origen, destino = sys.argv[sys.argv.index('--') + 1:][:2]
    os.makedirs(destino, exist_ok=True)
    for archivo, datos in ROLLS.items():
        preparar(origen, destino, archivo, **datos)


if __name__ == '__main__':
    main()
