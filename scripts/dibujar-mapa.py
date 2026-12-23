# Dibuja el mapa de "Dónde encontrarnos" (img/mapa-zona.svg) con las calles reales de OpenStreetMap y los colores de la
# marca: las manzanas son bollos en una bandeja y el punto de retiro lleva un roll visto de arriba. Los nombres de las
# calles van aparte, en index.html, para que usen la tipografía de la web (mismo viewBox).
#
# Correr con (hace falta shapely: pip install shapely):
#   python3 scripts/dibujar-mapa.py
#
# Si cambia el punto de retiro: cambiar PUNTO, correrlo de nuevo y reubicar los nombres de .local-calles en index.html.
import json
import math
import pathlib
import urllib.parse
import urllib.request

from shapely import geometry, ops

PUNTO = (-32.3192475, -58.0618807)  # latitud y longitud; queda en el 0,0 del dibujo
METROS_POR_GRADO_LAT = 110900
METROS_POR_GRADO_LON = 111320 * math.cos(math.radians(PUNTO[0]))
ANCHO, ALTO = 1120, 900  # metros: una unidad del SVG es un metro
MARGEN = 150  # metros de más alrededor, para que el borde del dibujo no muestre puntas de calles
SALIDA = pathlib.Path(__file__).resolve().parent.parent / 'img' / 'mapa-zona.svg'

# Los mismos valores que los tokens de cinniminies.css: un SVG cargado como imagen no puede leerlos.
CREMA, CREMA_CARD, CAFE, CAFE_SUAVE = '#FFF8E7', '#FFFBF2', '#3A2417', '#6B4631'
CANELA, CANELA_TOSTADA, CANELA_CLARA = '#D98F3E', '#8B4226', '#F0B873'
MASAS = ('#F3DDB4', '#EFD5A6', '#F6E3C0')  # tonos entre la crema suave y la canela clara, uno por manzana

ANCHO_AVENIDA, ANCHO_CALLE, ANCHO_PASAJE = 30, 17, 9  # metros, exagerados para que se lean en el celular
AVENIDAS = ('trunk', 'primary', 'secondary', 'tertiary')
PASAJES = ('service', 'footway', 'living_street', 'track')
MANZANA_MINIMA = 250  # metros cuadrados: lo más chico son retazos entre calles


def bajar_zona():
    lat, lon = PUNTO
    alto, ancho = (ALTO / 2 + MARGEN) / METROS_POR_GRADO_LAT, (ANCHO / 2 + MARGEN) / METROS_POR_GRADO_LON
    caja = f'({lat - alto},{lon - ancho},{lat + alto},{lon + ancho})'
    capas = ''.join(f'way[{capa}]{caja};' for capa in ('highway', 'railway', 'leisure', 'landuse'))
    consulta = urllib.parse.urlencode({'data': f'[out:json][timeout:60];({capas});out geom;'}).encode()
    pedido = urllib.request.Request('https://overpass-api.de/api/interpreter', consulta, {'User-Agent': 'dibujar-mapa'})
    with urllib.request.urlopen(pedido, timeout=90) as respuesta:
        return json.load(respuesta)['elements']


def a_metros(via):
    return [((p['lon'] - PUNTO[1]) * METROS_POR_GRADO_LON, (PUNTO[0] - p['lat']) * METROS_POR_GRADO_LAT)
            for p in via['geometry']]


def partes_de(forma):
    """Las piezas sueltas de una forma de shapely, sea una sola o varias."""
    return [parte for parte in getattr(forma, 'geoms', [forma]) if not parte.is_empty]


def ancho_de(tipo):
    if tipo.removesuffix('_link') in AVENIDAS:
        return ANCHO_AVENIDA
    return ANCHO_PASAJE if tipo in PASAJES else ANCHO_CALLE


def temblar(x, y):
    """Corre un punto hasta un par de metros, siempre igual para el mismo punto: el borde queda hecho a mano."""
    return (x + 1.7 * math.sin(y / 13 + x / 37) + 0.8 * math.sin(y / 5.3),
            y + 1.7 * math.sin(x / 11 - y / 41) + 0.8 * math.sin(x / 4.7))


def trazo(puntos, decimales=1):
    """Contorno cerrado y suave: una curva que pasa por el medio de cada par de puntos."""
    medios = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in zip(puntos, puntos[1:] + puntos[:1])]
    siguientes = zip(puntos[1:] + puntos[:1], medios[1:] + medios[:1])
    curvas = ''.join('Q' + ' '.join(f'{n:.{decimales}f}' for n in (*p, *m)) for p, m in siguientes)
    return f'M{medios[0][0]:.{decimales}f} {medios[0][1]:.{decimales}f}{curvas}Z'


def linea(puntos):
    return 'M' + 'L'.join(f'{x:.0f} {y:.0f}' for x, y in puntos)


def bollo(poligono):
    """El contorno de una manzana, con las esquinas redondeadas como masa leudada."""
    redondo = poligono.buffer(-9).buffer(9)
    contornos = [aro for parte in partes_de(redondo) if parte.area > MANZANA_MINIMA for aro in (parte.exterior, *parte.interiors)]
    # Sin decimales: a esta escala no se nota y el archivo pesa un tercio menos.
    return ''.join(trazo([temblar(*p) for p in aro.simplify(0.8).segmentize(16).coords[:-1]], decimales=0) for aro in contornos)


def espolvoreado(poligono):
    """Puntitos de canela adentro de un parque, en vez del verde de siempre."""
    adentro = poligono.buffer(-8)
    x0, y0, x1, y1 = adentro.bounds
    granos = []
    for i in range(int((x1 - x0) / 15) + 1):
        for j in range(int((y1 - y0) / 15) + 1):
            x = x0 + i * 15 + 5 * math.sin(i * 12.9 + j * 78.2)
            y = y0 + j * 15 + 5 * math.sin(i * 39.3 + j * 11.1)
            if adentro.contains(geometry.Point(x, y)):
                granos.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{2 + math.sin(i * 5 + j * 3) * 0.7:.1f}"/>')
    return ''.join(granos)


def pincel(puntos, ancho_en):
    """Trazo de ancho variable (ancho_en recibe el avance de 0 a 1), como contorno relleno."""
    izquierda, derecha = [], []
    for i, (x, y) in enumerate(puntos):
        antes, despues = puntos[max(0, i - 1)], puntos[min(len(puntos) - 1, i + 1)]
        dx, dy = despues[0] - antes[0], despues[1] - antes[1]
        medio = ancho_en(i / (len(puntos) - 1)) / 2 / (math.hypot(dx, dy) or 1)
        izquierda.append((x - dy * medio, y + dx * medio))
        derecha.append((x + dy * medio, y - dx * medio))
    return trazo(izquierda + derecha[::-1])


def punto_de_retiro():
    """El pin, con la punta en 0,0. La cabeza es un roll: la masa se enrolla y termina en un escalón en el borde."""
    centro_y, radio, vuelta = -130, 61, 17  # `vuelta`: cuánto se achica el radio en cada vuelta
    inicio = math.radians(35)

    def espiral(desde, hasta, pasos):
        puntos = []
        for i in range(pasos + 1):
            giro = desde + (hasta - desde) * i / pasos
            r = (radio - vuelta * giro) * (1 + 0.012 * math.sin(giro * 19) + 0.008 * math.sin(giro * 31))
            angulo = inicio + giro * math.tau
            puntos.append((r * math.cos(angulo), centro_y + r * 0.97 * math.sin(angulo)))
        return puntos

    gota = [(-5, -5), (-24, -42), (-54, -80), (-73, -118), (-70, -160), (-44, -192), (-4, -203), (39, -194), (69, -164),
            (75, -122), (57, -82), (27, -44), (6, -4), (0, 1)]
    relleno = espiral(0.97, 3.2, 90)
    return (
        f'<ellipse cx="7" cy="3" rx="34" ry="10" fill="{CAFE}" opacity=".22"/>'
        f'<path fill="{CANELA_TOSTADA}" d="{trazo(gota)}"/>'
        f'<path fill="{CREMA_CARD}" stroke="{CANELA_CLARA}" stroke-width="4" d="{trazo(espiral(0, 1, 44))}"/>'
        f'<path fill="{CANELA}" d="{pincel(relleno, lambda t: 4 + 4 * math.sin(math.pi * t) ** 0.6)}"/>'
    )


def dibujar(vias):
    lienzo = geometry.box(-ANCHO / 2 - 40, -ALTO / 2 - 40, ANCHO / 2 + 40, ALTO / 2 + 40)
    calles, trenes, parques = [], [], []
    for via in vias:
        datos, puntos = via['tags'], a_metros(via)
        if 'highway' in datos:
            calles.append(geometry.LineString(puntos).buffer(ancho_de(datos['highway']) / 2))
        elif datos.get('railway') == 'rail':
            trenes.append(geometry.LineString(puntos))
        elif datos.get('leisure') in ('park', 'pitch') or datos.get('landuse') == 'cemetery':
            parques.append(geometry.Polygon(puntos))
    manzanas = lienzo.difference(ops.unary_union(calles))
    parques = ops.unary_union(parques).intersection(manzanas)

    dibujos = [bollo(m) for m in partes_de(manzanas)]
    masa = [''.join(dibujos[tono::len(MASAS)]) for tono in range(len(MASAS))]
    vias_tren = ''.join(linea(tramo.coords) for tren in trenes for tramo in partes_de(tren.intersection(lienzo)))
    return ''.join((
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-ANCHO // 2} {-ALTO // 2} {ANCHO} {ALTO}" ',
        f'width="{ANCHO}" height="{ALTO}">',
        '<!-- Hecho con scripts/dibujar-mapa.py. Calles: © OpenStreetMap contributors (ODbL). -->',
        f'<path fill="{CREMA}" d="M{-ANCHO // 2} {-ALTO // 2}h{ANCHO}v{ALTO}h{-ANCHO}z"/>',
        *(f'<path fill="{color}" d="{d}"/>' for color, d in zip(MASAS, masa)),
        *(f'<path fill="{CANELA_CLARA}" opacity=".55" d="{contorno}"/>'
          f'<g fill="{CANELA_TOSTADA}" opacity=".5">{espolvoreado(p)}</g>'
          for p in partes_de(parques) if (contorno := bollo(p))),
        f'<g fill="none" stroke="{CAFE_SUAVE}" opacity=".6"><path stroke-width="2.5" d="{vias_tren}"/>',
        f'<path stroke-width="11" stroke-dasharray="2.5 11" d="{vias_tren}"/></g>',
        punto_de_retiro(),
        '</svg>\n',
    ))


if __name__ == '__main__':
    SALIDA.write_text(dibujar(bajar_zona()), encoding='utf-8')
    print(f'{SALIDA.name}: {SALIDA.stat().st_size / 1024:.0f} KB')
