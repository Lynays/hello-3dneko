"""Headless Blender worker for Hello 3DNeko Studio.

Runs strictly inside a child Blender process (GPL-isolated from MIT pipeline).
Supports:
  - probe: report Blender version and Cycles GPU/CPU availability.
  - render-preview: load an input .blend/.glb (or generate a procedural open-demo
    layered quad mesh), compute topology telemetry, and render ten orthographic
    studio preview PNGs.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
import time
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

try:
    import _cycles
except ImportError:
    _cycles = None

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from blender_runtime import configure_cycles, junk_objects
from topology_inspector import inspect_mesh_object, load_scene_file


def _parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--action", choices=("probe", "render-preview"), required=True)
    parser.add_argument("--input", default="", help="Optional .blend/.glb/.gltf path; blank builds open demo mesh")
    parser.add_argument("--out", required=True, help="Output directory for JSON and PNG renders")
    parser.add_argument("--res", type=int, default=512, help="Render width/height in pixels")
    parser.add_argument("--samples", type=int, default=12, help="Cycles samples for quick preview")
    return parser.parse_args(argv)


def _add_material(name: str, color: tuple[float, float, float, float], roughness: float = 0.45):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is not None:
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def _build_open_demo_scene() -> list[bpy.types.Object]:
    """Create a clean procedural quad red apple (body + stem + leaf) for engineering & Cycles self-check."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    created: list[bpy.types.Object] = []

    mat_apple = _add_material("Apple_Skin", (0.78, 0.14, 0.16, 1.0), 0.32)
    mat_stem = _add_material("Apple_Stem", (0.28, 0.17, 0.09, 1.0), 0.68)
    mat_leaf = _add_material("Apple_Leaf", (0.22, 0.54, 0.20, 1.0), 0.42)

    # 1. Pure-quad lathe red apple body with natural crown & base dimples
    bm = bmesh.new()
    segs = 32
    rings_n = 20
    rings: list[list[Any]] = []
    for r in range(1, rings_n):
        t = r / rings_n  # 0=bottom, 1=top
        phi = t * math.pi
        # Classic plump apple silhouette: slightly wider upper shoulder, gentle top/bottom dimples
        rad = 0.255 * math.sin(phi) * (1.0 + 0.14 * math.sin(phi * 1.15) - 0.08 * math.cos(phi))
        rad = max(0.018, rad)
        dimple = 0.0
        if t > 0.78:
            dimple = -0.068 * ((t - 0.78) / 0.22) ** 2
        elif t < 0.20:
            dimple = 0.042 * ((0.20 - t) / 0.20) ** 2
        z = 0.24 - 0.23 * math.cos(phi) + dimple
        ring = []
        for i in range(segs):
            a = (i / segs) * math.tau
            # Subtle 5-lobe organic apple contour
            lobe = 1.0 + 0.022 * math.cos(a * 5.0) * math.sin(phi)
            ring.append(bm.verts.new((math.sin(a) * rad * lobe, -math.cos(a) * rad * lobe, z)))
        rings.append(ring)

    for r in range(len(rings) - 1):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((rings[r][i], rings[r][ni], rings[r + 1][ni], rings[r + 1][i]))

    # Close bottom and top dimples cleanly with quads (even ring count -> quad fan cap)
    bot_center = bm.verts.new((0.0, 0.0, 0.055))
    top_center = bm.verts.new((0.0, 0.0, 0.398))
    for i in range(0, segs, 2):
        i1 = (i + 1) % segs
        i2 = (i + 2) % segs
        bm.faces.new((bot_center, rings[0][i2], rings[0][i1], rings[0][i]))
        bm.faces.new((top_center, rings[-1][i], rings[-1][i1], rings[-1][i2]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    apple_me = bpy.data.meshes.new("Test_Apple_Body")
    bm.to_mesh(apple_me)
    bm.free()
    for poly in apple_me.polygons:
        poly.use_smooth = True
    apple_obj = bpy.data.objects.new("Test_Apple_Body", apple_me)
    bpy.context.scene.collection.objects.link(apple_obj)
    apple_obj.data.materials.append(mat_apple)
    created.append(apple_obj)

    # 2. Curved quad apple stem
    bm_stem = bmesh.new()
    stem_segs = 10
    stem_rings = []
    for k in range(7):
        u = k / 6.0
        cx = 0.018 * (u ** 1.6)
        cy = -0.010 * (u ** 1.4)
        cz = 0.392 + u * 0.115
        sr = 0.011 * (1.0 - 0.25 * u) + 0.004 * (u ** 3)
        ring = []
        for i in range(stem_segs):
            a = (i / stem_segs) * math.tau
            ring.append(bm_stem.verts.new((cx + math.cos(a) * sr, cy + math.sin(a) * sr, cz)))
        stem_rings.append(ring)
    for k in range(len(stem_rings) - 1):
        for i in range(stem_segs):
            ni = (i + 1) % stem_segs
            bm_stem.faces.new((stem_rings[k][i], stem_rings[k][ni], stem_rings[k + 1][ni], stem_rings[k + 1][i]))
    bmesh.ops.recalc_face_normals(bm_stem, faces=bm_stem.faces[:])
    stem_me = bpy.data.meshes.new("Test_Apple_Stem")
    bm_stem.to_mesh(stem_me)
    bm_stem.free()
    for poly in stem_me.polygons:
        poly.use_smooth = True
    stem_obj = bpy.data.objects.new("Test_Apple_Stem", stem_me)
    bpy.context.scene.collection.objects.link(stem_obj)
    stem_obj.data.materials.append(mat_stem)
    created.append(stem_obj)

    # 3. Crisp quad apple leaf tucked beside the stem
    bm_leaf = bmesh.new()
    leaf_rows = []
    for r in range(7):
        u = r / 6.0
        w = 0.056 * math.sin(u * math.pi)
        lx = 0.014 + u * 0.145
        ly = -0.006 - u * 0.032
        lz = 0.445 + math.sin(u * math.pi) * 0.036 - u * 0.012
        arch = 0.010 * math.sin(u * math.pi)
        leaf_rows.append([
            bm_leaf.verts.new((lx, ly - w, lz + arch)),
            bm_leaf.verts.new((lx, ly, lz - arch * 0.3)),
            bm_leaf.verts.new((lx, ly + w, lz + arch)),
        ])
    for r in range(len(leaf_rows) - 1):
        for c in range(2):
            bm_leaf.faces.new((leaf_rows[r][c], leaf_rows[r][c + 1], leaf_rows[r + 1][c + 1], leaf_rows[r + 1][c]))
    bmesh.ops.recalc_face_normals(bm_leaf, faces=bm_leaf.faces[:])
    leaf_me = bpy.data.meshes.new("Test_Apple_Leaf")
    bm_leaf.to_mesh(leaf_me)
    bm_leaf.free()
    for poly in leaf_me.polygons:
        poly.use_smooth = True
    leaf_obj = bpy.data.objects.new("Test_Apple_Leaf", leaf_me)
    bpy.context.scene.collection.objects.link(leaf_obj)
    leaf_obj.data.materials.append(mat_leaf)
    created.append(leaf_obj)

    return created


def _configure_preview_denoising(cycles, device: str) -> None:
    # A GPU backend alone does not guarantee an available denoiser.
    if getattr(_cycles, "with_openimagedenoise", False):
        cycles.use_denoising = True
    elif device == "OPTIX":
        cycles.denoiser = "OPTIX"
        cycles.use_denoising = True
    else:
        cycles.use_denoising = False


def _setup_studio_render(scene: bpy.types.Scene, res: int, samples: int) -> tuple[str, bpy.types.Object]:
    world = bpy.data.worlds.new("StudioPreviewWorld")
    scene.world = world
    world.use_nodes = True
    bg = next((n for n in world.node_tree.nodes if n.type == "BACKGROUND"), None)
    if bg is not None:
        bg.inputs[0].default_value = (0.075, 0.102, 0.145, 1.0)
        bg.inputs[1].default_value = 0.65

    device = configure_cycles(scene)
    scene.cycles.samples = max(4, samples)
    _configure_preview_denoising(scene.cycles, device)
    scene.render.image_settings.file_format = "PNG"
    scene.render.resolution_x = res
    scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.pixel_aspect_x = scene.render.pixel_aspect_y = 1.0
    scene.render.use_border = False
    scene.render.use_compositing = False
    scene.render.use_sequencer = False
    scene.view_settings.view_transform = "AgX"

    for name, loc, energy, size, color in (
        ("StudioKey", (-2.2, -2.8, 3.0), 420.0, 3.0, (1.0, 0.92, 0.84)),
        ("StudioFill", (2.2, -2.2, 1.7), 190.0, 2.8, (0.80, 0.87, 1.0)),
        ("StudioRim", (-0.3, 2.5, 2.3), 360.0, 2.4, (0.84, 0.88, 1.0)),
    ):
        ldata = bpy.data.lights.new(name=name, type="AREA")
        ldata.energy = energy
        ldata.size = size
        ldata.color = color
        lobj = bpy.data.objects.new(name=name, object_data=ldata)
        scene.collection.objects.link(lobj)
        lobj.location = loc
        lobj.rotation_euler = (Vector((0.0, 0.0, 0.95)) - lobj.location).to_track_quat("-Z", "Y").to_euler()

    cdata = bpy.data.cameras.new(name="StudioCam")
    cdata.type = "ORTHO"
    cam = bpy.data.objects.new(name="StudioCam", object_data=cdata)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return device, cam


def _world_bounds(mesh_objs: list[bpy.types.Object]) -> tuple[Vector, Vector]:
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for obj in mesh_objs:
        for corner in obj.bound_box:
            pt = obj.matrix_world @ Vector(corner)
            mins.x, mins.y, mins.z = min(mins.x, pt.x), min(mins.y, pt.y), min(mins.z, pt.z)
            maxs.x, maxs.y, maxs.z = max(maxs.x, pt.x), max(maxs.y, pt.y), max(maxs.z, pt.z)
    if mins.x > maxs.x:
        return Vector((-0.5, -0.5, 0.0)), Vector((0.5, 0.5, 1.6))
    return mins, maxs


def action_probe(out_dir: Path) -> dict:
    scene = bpy.context.scene
    device = configure_cycles(scene)
    prefs = bpy.context.preferences.addons.get("cycles")
    compute_type = prefs.preferences.compute_device_type if prefs else "CPU"
    payload = {
        "ok": True,
        "blender_version": bpy.app.version_string,
        "cycles_device": device,
        "compute_device_type": compute_type,
        "python_version": sys.version.split()[0],
    }
    (out_dir / "probe.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return payload


def action_render_preview(input_path: str, out_dir: Path, res: int, samples: int) -> dict:
    t0 = time.perf_counter()
    source_kind = "procedural_open_demo"
    if input_path:
        src = Path(input_path)
        if not src.is_file():
            raise FileNotFoundError(f"Input asset not found: {src}")
        load_scene_file(src)
        source_kind = src.name
    else:
        _build_open_demo_scene()

    junk = set(junk_objects(bpy.context.scene.objects))
    mesh_objs = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.visible_get() and not o.hide_render and o not in junk]
    if not mesh_objs:
        raise RuntimeError("No visible mesh objects found in scene")

    part_reports = [inspect_mesh_object(obj) for obj in sorted(mesh_objs, key=lambda o: o.name)]
    total_faces = sum(r.get("faces_raw", 0) for r in part_reports)
    total_verts = sum(r.get("verts_raw", r.get("welded_verts", 0)) for r in part_reports)
    total_quads = sum(int(round(r.get("faces_raw", 0) * r.get("raw_quad_ratio", 0.0))) for r in part_reports)
    non_manifold = sum(r.get("welded_non_manifold_edges", 0) for r in part_reports)
    quad_pct = round(100.0 * total_quads / max(1, total_faces), 2)

    scene = bpy.context.scene
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    evaluated = [obj.evaluated_get(deps) for obj in mesh_objs]
    mins, maxs = _world_bounds(evaluated)
    center = (mins + maxs) * 0.5
    span = max(max(maxs - mins), 0.001)
    corners = [obj.matrix_world @ Vector(c) - center for obj in evaluated for c in obj.bound_box]
    for obj in scene.objects:
        if obj.type == "LIGHT" or (obj.type == "MESH" and obj not in mesh_objs):
            obj.hide_render = True
    device, cam = _setup_studio_render(scene, res=res, samples=samples)
    for obj in scene.objects:
        if obj.type == "LIGHT" and not obj.hide_render:
            ratio = span / 1.9
            obj.location = center + (obj.location - Vector((0, 0, 0.95))) * ratio
            obj.data.size *= ratio
            obj.data.energy *= ratio ** 2
    views = {}
    # Camera positions in Blender world axes. Front is -Y, up is +Z.
    camera_presets = (
        ("front", (0, -1, 0)), ("three_quarter", (-1, -1, 0.24)),
        ("left", (-1, 0, 0)), ("rear_left", (-1, 1, 0.24)),
        ("back", (0, 1, 0)), ("rear_right", (1, 1, 0.24)),
        ("right", (1, 0, 0)), ("front_right", (1, -1, 0.24)),
        ("top", (0, 0, 1)), ("bottom", (0, 0, -1)),
    )
    rotations = {name: (-Vector(d)).to_track_quat("-Z", "Y") for name, d in camera_presets}
    # One common scale across the entire turntable, including diagonal views.
    extent = max(max(abs(p.x), abs(p.y)) for q in rotations.values()
                 for c in corners for p in [q.inverted() @ c])
    cam.data.ortho_scale = max(extent * 2.18, 0.001)
    cam.data.clip_start = span * 0.01
    cam.data.clip_end = span * 8
    cam.rotation_mode = "QUATERNION"
    for label, direction in camera_presets:
        cam.location = center + Vector(direction).normalized() * (span * 2.6)
        cam.rotation_quaternion = rotations[label]
        png_path = out_dir / f"preview_{label}.png"
        bpy.context.scene.render.filepath = str(png_path)
        bpy.ops.render.render(write_still=True)
        views[label] = png_path.name

    payload = {
        "ok": True,
        "source": source_kind,
        "blender_version": bpy.app.version_string,
        "cycles_device": device,
        "elapsed_seconds": round(time.perf_counter() - t0, 2),
        "summary": {
            "mesh_count": len(mesh_objs),
            "vertex_count": total_verts,
            "face_count": total_faces,
            "quad_pct": quad_pct,
            "non_manifold_edges": non_manifold,
            "bbox_size": [round(maxs.x - mins.x, 4), round(maxs.y - mins.y, 4), round(maxs.z - mins.z, 4)],
        },
        "parts": [
            {
                "name": r.get("name", ""),
                "faces": r.get("faces_raw", 0),
                "quad_pct": round(100.0 * r.get("raw_quad_ratio", 0.0), 2),
                "non_manifold_edges": r.get("welded_non_manifold_edges", 0),
            }
            for r in part_reports
        ],
        "renders": views,
        "camera_directions": dict(camera_presets),
        "ortho_scale": cam.data.ortho_scale,
        "resolution": res,
        "samples": scene.cycles.samples,
        "frame": scene.frame_current,
    }
    (out_dir / "preview_report.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return payload


def main() -> int:
    args = _parse_args()
    out_dir = Path(args.out).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    if args.action == "probe":
        result = action_probe(out_dir)
    else:
        result = action_render_preview(args.input, out_dir, res=args.res, samples=args.samples)
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
