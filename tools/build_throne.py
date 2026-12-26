"""Builds public/models/throne.glb, the throne the mannequin sits on.

Run:  blender -b --factory-startup -P tools/build_throne.py -- public/models/throne.glb

Written in the site's own coordinates, metres: +X his left, +Y up, +Z the way he faces. The seat,
armrests and backrest sit where the poses in portfolio.config.ts put his body, so move them together.
Materials and motion come from src/scene/throne.ts: the Ring turns and the Float blocks hover.
"""
import math
import sys

import bpy
from mathutils import Matrix, Vector

FLOOR = -0.32
DAIS = -0.11  # where his feet stand
SEAT = 0.335
ARM = 0.62  # top of the arm pads
INNER = 0.29  # half the width between the arms
BACK_Z = -0.12  # backrest face at seat height
BACK_TILT = math.radians(8)

TO_BLENDER = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
XY = Matrix.Identity(4)
#: Shapes drawn as (z, y) and extruded along X
SIDE = Matrix(((0, 0, 1, 0), (0, 1, 0, 0), (1, 0, 0, 0), (0, 0, 0, 1)))
#: The whole back leans, pivoting where it meets the seat
BACK = Matrix.Translation((0, SEAT, BACK_Z)) @ Matrix.Rotation(-BACK_TILT, 4, "X") @ Matrix.Translation((0, -SEAT, 0))

bpy.ops.wm.read_factory_settings(use_empty=True)
MATERIALS = {n: bpy.data.materials.new(n) for n in ("Concrete", "Dark", "Pad", "Light")}
parts = {n: [] for n in MATERIALS}


def at(x, y, z):
    return Matrix.Translation((x, y, z))


def add_mesh(material, verts, faces, matrix=XY, smooth=False):
    mesh = bpy.data.meshes.new(material)
    mesh.from_pydata([TO_BLENDER @ matrix @ Vector(v) for v in verts], [], faces)
    mesh.validate()
    for poly in mesh.polygons:
        poly.use_smooth = smooth
    obj = bpy.data.objects.new(material, mesh)
    bpy.context.collection.objects.link(obj)
    parts[material].append(obj)
    return obj


def add_curve(material, splines, matrix=XY, extrude=0.0, bevel=0.0, fill="BOTH", dims="2D", res=1, closed=True, smooth=False):
    """Flat outlines (first one filled, those inside it cut out), or tubes when dims is 3D."""
    data = bpy.data.curves.new(material, "CURVE")
    data.dimensions = dims
    if dims == "2D":
        data.fill_mode = fill
        data.extrude = extrude
        data.offset = -bevel
    data.bevel_depth = bevel
    data.bevel_resolution = res
    for points in splines:
        spline = data.splines.new("POLY")
        spline.points.add(len(points) - 1)
        for p, co in zip(spline.points, points):
            p.co = (*co, *([0] * (3 - len(co))), 1)
        spline.use_cyclic_u = closed
    obj = bpy.data.objects.new(material, data)
    bpy.context.collection.objects.link(obj)
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(obj)
    mesh.transform(TO_BLENDER @ matrix)
    for poly in mesh.polygons:
        poly.use_smooth = smooth
    out = bpy.data.objects.new(material, mesh)
    bpy.context.collection.objects.link(out)
    parts[material].append(out)
    return out


def box(material, x0, x1, y0, y1, z0, z1, bevel=0.006, matrix=XY):
    outline = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    return add_curve(material, [outline], matrix @ at(0, 0, (z0 + z1) / 2), (z1 - z0) / 2 - bevel, bevel, res=0)


def lathe(material, profile, matrix=XY, sides=8, smooth=False):
    """Turned shape: profile is (radius, height) from the bottom up."""
    verts, faces = [], []
    for r, y in profile:
        for i in range(sides):
            a = (i + 0.5) / sides * math.tau
            verts.append((max(r, 1e-4) * math.cos(a), y, max(r, 1e-4) * math.sin(a)))
    for k in range(len(profile) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            faces.append((k * sides + i, (k + 1) * sides + i, (k + 1) * sides + j, k * sides + j))
    faces.append(tuple(range(sides)))
    faces.append(tuple(reversed(range((len(profile) - 1) * sides, len(profile) * sides))))
    return add_mesh(material, verts, faces, matrix, smooth)


def circle(cx, cy, r, n=24):
    return [(cx + r * math.cos(i / n * math.tau), cy + r * math.sin(i / n * math.tau)) for i in range(n)]


def ring_outline(r0, r1, a0, a1, n=4):
    arc = [a0 + (a1 - a0) * i / n for i in range(n + 1)]
    return [(math.cos(a) * r1, math.sin(a) * r1) for a in arc] + [(math.cos(a) * r0, math.sin(a) * r0) for a in reversed(arc)]


def slab(x0, x1, y0, y1, z0, z1, joints=(), slant=0.0, matrix=XY, holes=True, material="Concrete"):
    """Cast wall: separate pours meeting in V joints, a slanted top, and formwork tie holes in front."""
    levels = [y0, *joints, y1]
    for i, (a, b) in enumerate(zip(levels, levels[1:])):
        lift = slant if i == len(levels) - 2 else 0
        outline = [(x0, a), (x1, a), (x1, b + max(0, lift)), (x0, b + max(0, -lift))]
        add_curve(material, [outline], matrix @ at(0, 0, (z0 + z1) / 2), (z1 - z0) / 2 - 0.007, 0.007, res=0)
        if not holes:
            continue
        inset = min(0.045, (x1 - x0) * 0.24)
        for y in {a + 0.045, b - 0.045}:
            for x in (x0 + inset, x1 - inset):
                m = matrix @ at(x, y, z1 - 0.002) @ Matrix.Rotation(math.pi / 2, 4, "X")
                lathe("Dark", [(0.0095, 0), (0.0095, 0.0032), (0.006, 0.0026)], m, 12)


# ---------------------------------------------------------------- launch pad
FLAT = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
PAD_Z = 0.2
MID = -0.215


def disc(material, r, y0, y1, bevel=0.007, sides=64):
    add_curve(material, [circle(0, PAD_Z, r, sides)], FLAT @ at(0, 0, (y0 + y1) / 2), (y1 - y0) / 2 - bevel, bevel, res=0)


disc("Concrete", 0.95, FLOOR, MID - 0.02)
disc("Dark", 0.86, MID - 0.03, MID, 0.002)
# A ring, not a disc: a full one shows through the dark disc from far away
add_curve("Light", [circle(0, PAD_Z, 0.868, 64), circle(0, PAD_Z, 0.85, 64)], FLAT @ at(0, 0, MID - 0.01), 0.002, 0.001, res=0)
# Upper deck: eight cast segments round a dark hub
GAP = 0.006
for k in range(8):
    a0, a1 = k * math.tau / 8 + math.pi / 8, (k + 1) * math.tau / 8 + math.pi / 8
    outline = [(x, z + PAD_Z) for x, z in ring_outline(0.47, 0.76, a0 + GAP, a1 - GAP, 8)]
    add_curve("Concrete", [outline], FLAT @ at(0, 0, (MID + DAIS) / 2), (DAIS - MID) / 2 - 0.007, 0.007, res=0)
disc("Dark", 0.755, MID, DAIS - 0.018, 0.002)
disc("Concrete", 0.455, MID, DAIS, 0.007)
for k in range(24):
    a = k * math.tau / 24
    if k % 3:
        add_curve("Dark", [[(math.cos(b) * r, math.sin(b) * r + PAD_Z) for b, r in ((a - 0.02, 0.8), (a + 0.02, 0.8), (a + 0.02, 0.9), (a - 0.02, 0.9))]], FLAT @ at(0, 0, MID - 0.0195), 0.002, 0.0005, res=0)

# ---------------------------------------------------------------- seat
ARM_W = 0.125
OUT = INNER + ARM_W
FRONT = 0.315
# Core block, set back so the seat slab floats over a line of light
slab(-0.27, 0.27, DAIS, 0.18, -0.2, 0.17, (0.035,))
box("Dark", -0.255, 0.255, 0.18, 0.205, -0.19, 0.155, 0.002)
box("Light", -0.262, 0.262, 0.187, 0.196, -0.18, 0.162, 0.001)
slab(-INNER + 0.003, INNER - 0.003, 0.205, 0.285, -0.2, FRONT, holes=False)
add_curve("Light", [[(-0.2, 0.243), (0.2, 0.243), (0.2, 0.248), (-0.2, 0.248)]], at(0, 0, FRONT), 0.0015, 0.0005, res=0)

# Seat pads: three channels
z0 = BACK_Z - 0.01
for i in range(3):
    a = z0 + (FRONT - 0.012 - z0) * i / 3
    b = z0 + (FRONT - 0.012 - z0) * (i + 1) / 3
    add_curve("Pad", [[(-INNER + 0.012, a + 0.002), (INNER - 0.012, a + 0.002), (INNER - 0.012, b - 0.002), (-INNER + 0.012, b - 0.002)]], FLAT @ at(0, 0, (0.28 + SEAT) / 2), (SEAT - 0.28) / 2 - 0.016, 0.016, res=3, smooth=True)

# ---------------------------------------------------------------- arms: cantilevered beams on set-back piers
for s in (-1, 1):
    cx = s * (INNER + ARM_W / 2)
    half = ARM_W / 2
    beam = [(-0.21, 0.47), (0.12, 0.47), (0.335, 0.53), (0.335, 0.607), (-0.21, 0.607)]
    add_curve("Concrete", [beam], at(cx, 0, 0) @ SIDE, half - 0.007, 0.007, res=0)
    pier = [(-0.21, DAIS), (0.2, DAIS), (0.12, 0.455), (-0.21, 0.455)]
    add_curve("Concrete", [pier], at(cx, 0, 0) @ SIDE, half - 0.022, 0.007, res=0)
    box("Dark", cx - half + 0.022, cx + half - 0.022, 0.45, 0.475, -0.2, 0.105, 0.001)
    box("Light", cx - half + 0.017, cx + half - 0.017, 0.459, 0.466, -0.19, 0.11, 0.001)
    # Inset arm pad
    add_curve("Pad", [[(cx - half + 0.018, -0.17), (cx + half - 0.018, -0.17), (cx + half - 0.018, 0.25), (cx - half + 0.018, 0.25)]], FLAT @ at(0, 0, 0.606), 0.004, 0.01, res=2, smooth=True)
    # Control slits in the nose of the beam
    for i in range(3):
        x = cx + (i - 1) * 0.026
        box("Light" if i == 1 else "Dark", x - 0.0075, x + 0.0075, 0.553, 0.59, 0.327, 0.3365, 0.001)
    # Tie holes and a cut channel along the outer face
    side = at(s * OUT, 0, 0) @ Matrix.Rotation(-s * math.pi / 2, 4, "Z")
    for z in (-0.16, 0.0, 0.16):
        lathe("Dark", [(0.0095, -0.002), (0.0095, 0.0012), (0.006, 0.0006)], side @ at(0.545 * (-s), 0, 0) @ at(0, 0, z), 12)

# ---------------------------------------------------------------- back: stepped monoliths, taller on his right
slab(-0.2, 0.2, 0.2, 1.7, -0.13, -0.03, (0.62, 1.16), 0.13, BACK, holes=False)
slab(-0.325, -0.212, 0.0, 1.48, -0.17, -0.055, (0.5, 1.0), -0.05, BACK)
slab(0.212, 0.325, 0.0, 1.12, -0.17, -0.055, (0.56,), 0.05, BACK)
slab(-0.44, -0.337, 0.0, 1.1, -0.21, -0.1, (0.62,), -0.05, BACK)
slab(0.337, 0.44, 0.0, 0.84, -0.21, -0.1, (), 0.05, BACK)
# Light in the joints between them
for x, top in ((-0.206, 1.46), (0.206, 1.1)):
    box("Light", x - 0.004, x + 0.004, 0.3, top, -0.1, -0.064, 0.001, BACK)
for x, top in ((-0.331, 1.07), (0.331, 0.82)):
    box("Dark", x - 0.004, x + 0.004, 0.1, top, -0.16, -0.11, 0.001, BACK)

# Back pads: stacked channels, then a slit of light running up the monolith above his head
for i in range(7):
    a = 0.335 + i * 0.108
    add_curve("Pad", [[(-0.172, a + 0.002), (0.172, a + 0.002), (0.172, a + 0.106), (-0.172, a + 0.106)]], BACK @ at(0, 0, -0.018), 0.002, 0.016, res=3, smooth=True)
add_curve("Dark", [[(-0.022, 1.225), (0.022, 1.225), (0.022, 1.64), (-0.022, 1.62)]], BACK @ at(0, 0, -0.0305), 0.001, 0.001, res=0)
add_curve("Light", [[(-0.007, 1.24), (0.007, 1.24), (0.007, 1.622), (-0.007, 1.616)]], BACK @ at(0, 0, -0.029), 0.001, 0.0005, res=0)
for x in (-0.15, 0.15):
    for y in (1.21, 1.62):
        lathe("Dark", [(0.0095, 0), (0.0095, 0.0032), (0.006, 0.0026)], BACK @ at(x, y, -0.032) @ Matrix.Rotation(math.pi / 2, 4, "X"), 12)

# Reverse: ribs up the back of the middle monolith
for x in (-0.12, -0.04, 0.04, 0.12):
    box("Concrete", x - 0.016, x + 0.016, 0.25, 1.52 + x * 0.3, -0.175, -0.13, 0.005, BACK)
box("Light", -0.004, 0.004, 0.4, 1.4, -0.136, -0.129, 0.001, BACK)

static_parts = parts


def separate(name, matrix, build):
    """A node with its own origin, so the site can move it."""
    global parts
    parts = {n: [] for n in MATERIALS}
    build()
    made = [(n, o) for n, objects in parts.items() for o in objects]
    bpy.ops.object.select_all(action="DESELECT")
    for n, obj in made:
        obj.data.materials.clear()
        obj.data.materials.append(MATERIALS[n])
        obj.select_set(True)
    bpy.context.view_layer.objects.active = made[0][1]
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = obj.data.name = name
    obj.matrix_world = TO_BLENDER @ matrix @ TO_BLENDER.inverted()
    parts = static_parts


# ---------------------------------------------------------------- orbital ring behind his head
def build_ring():
    r, count = 0.55, 20
    for k in range(count):
        if k in (3, 4, 13):  # broken arc
            continue
        a0, a1 = k * math.tau / count + 0.012, (k + 1) * math.tau / count - 0.012
        wide = 0.03 if k % 5 == 0 else 0.0
        add_curve("Concrete", [ring_outline(r - 0.03 - wide * 0.5, r + 0.03 + wide, a0, a1)], XY, 0.021 + wide * 0.3, 0.005, res=0)
        add_curve("Light" if k % 5 else "Dark", [ring_outline(r - 0.004, r + 0.004, a0 + 0.03, a1 - 0.03)], at(0, 0, 0.0265 + wide * 0.3), 0.001, 0.0005, res=0)
    add_curve("Dark", [ring_outline(r - 0.009, r + 0.009, 5 * math.tau / count, 13 * math.tau / count, 32)], XY, 0.012, 0.002, res=0)
    add_curve("Dark", [ring_outline(r - 0.009, r + 0.009, 14 * math.tau / count, 23 * math.tau / count, 36)], XY, 0.012, 0.002, res=0)


separate("Ring", BACK @ at(0, 1.17, -0.27), build_ring)

# Blocks broken off the monoliths, hovering
FLOATS = [
    ((-0.60, 1.62, -0.36), (0.055, 0.085, 0.045), 0.3),
    ((0.40, 1.42, -0.16), (0.05, 0.12, 0.05), 0.0),
    ((0.55, 1.72, -0.4), (0.035, 0.05, 0.035), -0.4),
    ((-0.40, 1.83, -0.24), (0.035, 0.06, 0.04), 0.12),
    ((0.27, 1.30, -0.11), (0.056, 0.06, 0.055), 0.0),
]
for i, (pos, (w, h, d), turn) in enumerate(FLOATS):
    def build_block(w=w, h=h, d=d):
        slab(-w, w, -h, h, -d, d, (), h * 0.4, holes=w > 0.04)
        box("Light", -w * 0.7, w * 0.7, -h - 0.004, -h + 0.004, -d * 0.7, d * 0.7, 0.001)

    separate(f"Float{i}", BACK @ at(*pos) @ Matrix.Rotation(turn, 4, "Y"), build_block)

# ---------------------------------------------------------------- export
bpy.ops.object.select_all(action="DESELECT")
for name, objects in static_parts.items():
    for obj in objects:
        obj.data.materials.clear()
        obj.data.materials.append(MATERIALS[name])
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = joined.data.name = name
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=0.00005)
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    joined.data.calc_loop_triangles()
    print("THRONE", name, len(joined.data.loop_triangles), "tris")
    bpy.ops.object.select_all(action="DESELECT")

out = sys.argv[sys.argv.index("--") + 1]
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_yup=True, export_texcoords=False, export_animations=False)
