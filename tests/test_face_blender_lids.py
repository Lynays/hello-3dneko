# SPDX-License-Identifier: Apache-2.0
"""Headless Blender regression using only a generated split strip and synthetic landmarks."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


def run_fixture(folder):
    import bpy
    import numpy as np
    sys.path[:0] = [str(ROOT/"blender_scripts"/"face_expressions"), str(ROOT)]
    from install import install
    from scene import source_fingerprint, topology
    from verify import verify

    job = json.loads((folder/"job.json").read_text())
    eye = job["landmarks"]["eyes"]["L"]
    cx, cy = np.asarray(eye["upper"]+eye["lower"]).mean(0)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    xyz, faces = [], []
    for xs in (np.linspace(0,cx,73),np.linspace(cx,1,37)):
        offset = len(xyz)
        for y in np.linspace(0,1,97):
            for x in xs:
                z = .025*np.exp(-((x-cx)/.012)**2-((y-cy)/.025)**2)
                xyz.append((x,y,z))
        for row in range(96):
            for col in range(len(xs)-1):
                a = offset + row*len(xs)+col
                faces.append((a,a+1,a+1+len(xs),a+len(xs)))
    mesh = bpy.data.meshes.new("Two UV islands")
    mesh.from_pydata(xyz, [], faces)
    mesh.update()
    mesh.uv_layers.new(name="Original UV")
    mat = bpy.data.materials.new("FaceMat")
    mat.use_nodes = True
    mat.node_tree.nodes.get("Principled BSDF").name = "Synthetic skin"
    mesh.materials.append(mat)
    objs = []
    for name in ("Head", "Bangs"):
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        objs.append(obj)
    bpy.context.view_layer.update()
    eye_names = [o.name for o in objs]
    job["calibration"] = dict(head="Head", objects=eye_names, world_to_chart=np.eye(4).tolist(),
                              chart_to_world=np.eye(4).tolist(), span=1, front=[0,0,1],up=[0,-1,0],
                              topology={o.name:topology(o) for o in objs},
                              originals={o.name:source_fingerprint(o) for o in objs})
    install(job,folder)
    bpy.ops.wm.open_mainfile(filepath=str(folder/"expressions.blend"))
    verify(job,folder)


class BlenderLidTests(unittest.TestCase):
    def test_saved_lids_follow_or_freeze_and_keep_split_edges_closed(self):
        import importlib.util
        for _dep in ('numpy', 'scipy', 'cv2'):
            if importlib.util.find_spec(_dep) is None:
                self.skipTest('Install optional face-expressions dependencies (pip install -e .[face])')
        import numpy as np
        from pipeline.face_expressions.landmarks import proposal, read, refresh_colors
        from pipeline.face_expressions.paint import draw_atlases
        from tests.test_face_calibration_and_cache import _author_reviewed_landmarks, _make_synthetic_face_rgba
        exe = os.getenv("HELLO_3DNEKO_BLENDER_EXE") or os.getenv("BLENDER_BIN") or shutil.which("blender")
        if exe and not Path(exe).is_file() and not shutil.which(exe):
            exe = None
        if not exe:
            self.skipTest("Blender executable not configured")
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            profile = read(ROOT/"templates/face_expressions/profiles/stylized.json")
            profile.update(depth_resolution=128, preview_resolution=32, preview_samples=1)
            im = _make_synthetic_face_rgba(256)
            cal = dict(id="synthetic",resolution=256,world_to_chart=np.eye(4).tolist(),
                       chart_to_world=np.eye(4).tolist())
            doc = _author_reviewed_landmarks(proposal(im,cal,profile),cal)
            refresh_colors(doc,im)
            draw_atlases(im,doc,profile,folder)
            doc.setdefault("rig_overrides", {})["lid_smoothing_xy_enabled"] = False
            doc["eyes"]["R"].setdefault("geometry",{}).update(lid_smoothing_z_enabled=False,lid_drop_eye_height=0)
            eye = doc["eyes"]["L"]
            cx,cy = np.asarray(eye["upper"]+eye["lower"]).mean(0)
            ring = [[cx+dx,cy+dy] for dx,dy in ((-.012,-.012),(.012,-.012),(.012,.012),(-.012,.012))]
            doc["protected"] = [dict(name="mark",polygon=ring,geometry="paint_only"),
                                dict(name="clip",polygon=ring,geometry="freeze",objects=["Bangs"])]
            (folder/"job.json").write_text(json.dumps(dict(profile=profile,landmarks=doc,host_python=sys.executable)))
            result = subprocess.run([exe,"--background","--factory-startup","--threads","2","--python-exit-code","1",
                                     "--python",str(Path(__file__).resolve()),"--",tmp],
                                    capture_output=True,text=True,errors="replace")
            self.assertEqual(result.returncode,0,(result.stdout+result.stderr)[-5000:])
            qa = read(folder/"rig_qa.json")
            self.assertEqual(qa["errors"],[])
            self.assertEqual(qa["status"],"PASS")
            axis = np.asarray(qa["oblique_camera"]["matrix_world"])[:3,2]
            self.assertAlmostEqual(np.rad2deg(np.arccos(axis[2])),29.,places=3)
            audit = read(folder/"blink_audit.json")
            self.assertEqual(audit["status"],"PASS")
            self.assertEqual(qa["metrics"]["lid_smoothing"],audit["lid_smoothing"])
            self.assertEqual(audit["lid_smoothing"]["R"],dict(lid_smoothing_xy_enabled=False,lid_smoothing_z_enabled=False))
            self.assertEqual(qa["metrics"]["BlinkR_max_local_delta"],0.)
            for frame in audit["geometry"].values():
                self.assertTrue(frame["eyes"]["L"]["sculpted"])
                self.assertFalse(frame["eyes"]["R"]["sculpted"])
                self.assertLess(frame["eyes"]["L"]["residual_max_W"],.02)
                for part in frame["objects"].values():
                    self.assertEqual(part["seam"]["max_added_gap"],0.)
            objects = qa["metrics"]["lid_surfaces"]
            for report in objects.values():
                self.assertEqual(report["paired_edges"],96)
                for seam in report["blink"].values():
                    self.assertEqual(seam["max_added_gap"],0)
                    self.assertEqual(seam["max_delta_difference"],0)
            mark, = objects["Head"]["regions"]
            self.assertGreater(mark["poses"]["BlinkL"]["max_inside_delta_chart"],.001)
            clip = objects["Bangs"]["regions"][1]
            self.assertGreater(clip["crossing_edges"],0)
            for pose in clip["poses"].values():
                self.assertEqual(pose["max_inside_delta_chart"],0)


if __name__ == "__main__" and "--" in sys.argv:
    run_fixture(Path(sys.argv[-1]))
