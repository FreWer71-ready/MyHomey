#!/usr/bin/env python3
"""Anpassar en Avaturn-kropp efter sina plagg och sitt hår (MyHomey, Hälsa-avataren).

Problemet: Avaturns kläder och hårkalott ligger bara 0-4 mm från huden och skinnas lite annorlunda än kroppen.
I vilopositionen (avatar-pose.json) tränger huden därför igenom plaggen (byst, bak, hjässa), och kroppens
djupförpass i Avatar3D döljer plagget där. Skriptet poserar alla nät exakt som Avatar3D (`bake`: benens
rotationer ur pose.r, höftens position ur pose.t, linjär skinning), skjuter strålar längs hudens normal och drar in
huden så att varje plagg ligger minst `gap` utanför den. Förflyttningen räknas tillbaka till vilopose (invers av
vertexens skinningmatris) och skrivs in i kroppsfilen; inget räknas i webbläsaren.

Användning (från apps/web):
  python3 ../../scripts/avatar-fit.py public/avatar-ulrika.glb public/avatar-pose.json \
      public/avatar-ulrika-look.glb:0.005:0.025 'public/avatar-ulrika-hair.glb#avaturn_hair_0:0.004:0.008' \
      -o public/avatar-ulrika.glb
Kör om tills inget går igenom (5-6 varv; normalerna ändras när huden dras in). Hårets räckvidd bakåt hålls kort (8 mm):
djupare betyder att en kroppsdel sticker ut genom håret (öron), och då ska huden inte dras in.
Varje plagg anges som fil[#nät][:gap[:bakåt]] i meter: minsta avstånd utanför huden och hur djupt in i huden ett plagg
får ligga och ändå räknas (strålen bakåt stoppas av kroppens egen yta, så öron och fingrar påverkas inte av hår bakom).
Kräver numpy och trimesh (pip install trimesh rtree).
"""
import argparse, json, struct, sys
import numpy as np
import trimesh

CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def read_glb(path):
    b = open(path, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jl])
    off = 20 + jl
    bl = struct.unpack('<I', b[off:off + 4])[0]
    return j, bytearray(b[off + 8:off + 8 + bl])


def accessor(j, binb, i):
    a = j['accessors'][i]
    bv = j['bufferViews'][a['bufferView']]
    dt = np.dtype(CT[a['componentType']])
    n = NC[a['type']]
    start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = bv.get('byteStride', dt.itemsize * n)
    raw = np.frombuffer(bytes(binb), dtype=np.uint8)
    rows = np.lib.stride_tricks.as_strided(raw[start:], shape=(a['count'], dt.itemsize * n), strides=(stride, 1))
    out = np.ascontiguousarray(rows).view(dt).reshape(a['count'], n)
    if a.get('normalized'):
        out = out.astype(np.float64) / np.iinfo(dt).max
    return out, start, stride


def qmat(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def worlds(j, pose):
    """Nodernas världsmatriser med vilopositionen påsatt (som `bake` i Avatar3D)."""
    nodes = j['nodes']
    parent = {}
    for i, n in enumerate(nodes):
        for c in n.get('children', []):
            parent[c] = i
    W = {}

    def world(i):
        if i in W:
            return W[i]
        n = nodes[i]
        name = n.get('name', '')
        t = np.array(pose['t'][name] if name in pose.get('t', {}) else n.get('translation', [0, 0, 0]), float)
        r = pose['r'][name] if name in pose['r'] else n.get('rotation', [0, 0, 0, 1])
        s = np.array(n.get('scale', [1, 1, 1]), float)
        if 'matrix' in n:
            L = np.array(n['matrix'], float).reshape(4, 4).T
        else:
            L = np.eye(4); L[:3, :3] = qmat(r) * s; L[:3, 3] = t
        W[i] = (world(parent[i]) @ L) if i in parent else L
        return W[i]

    for i in range(len(nodes)):
        world(i)
    return W


def posed_meshes(path, pose):
    """[(namn, poserade positioner, index, skinningmatriser per vertex 3x3, prim-info)] för filens skinnade nät."""
    j, binb = read_glb(path)
    W = worlds(j, pose)
    out = []
    for ni, n in enumerate(j['nodes']):
        if 'mesh' not in n or 'skin' not in n:
            continue
        sk = j['skins'][n['skin']]
        ib, _, _ = accessor(j, binb, sk['inverseBindMatrices'])
        ib = ib.reshape(-1, 4, 4).transpose(0, 2, 1)  # kolumnordning
        M = np.array([W[jn] @ ib[k] for k, jn in enumerate(sk['joints'])])
        for pi, pr in enumerate(j['meshes'][n['mesh']]['primitives']):
            P, ps, pst = accessor(j, binb, pr['attributes']['POSITION'])
            J, _, _ = accessor(j, binb, pr['attributes']['JOINTS_0'])
            Wt, _, _ = accessor(j, binb, pr['attributes']['WEIGHTS_0'])
            Wt = Wt.astype(np.float64)
            Wt /= np.maximum(Wt.sum(1, keepdims=True), 1e-9)
            I, _, _ = accessor(j, binb, pr['indices'])
            S = np.einsum('vk,vkij->vij', Wt, M[J.astype(int)])  # 4x4 per vertex
            Ph = np.c_[P.astype(np.float64), np.ones(len(P))]
            PP = np.einsum('vij,vj->vi', S, Ph)[:, :3]
            out.append(dict(name=j['meshes'][n['mesh']].get('name', ''), pos=PP, idx=I.reshape(-1, 3).astype(np.int64),
                            lin=S[:, :3, :3], bind=P.astype(np.float64), acc=pr['attributes']['POSITION'], j=j, bin=binb))
    return out


def weld(P, tol=1e-5):
    key = np.round(P / tol).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    return inv.reshape(-1)


def first_hit(intersector, origins, dirs, maxd):
    """Avstånd till första träff per stråle (inf om ingen inom maxd)."""
    d = np.full(len(origins), np.inf)
    if not len(origins):
        return d
    loc, ri, _ = intersector.intersects_location(origins, dirs, multiple_hits=True)
    if len(ri):
        t = np.einsum('ij,ij->i', loc - origins[ri], dirs[ri])
        ok = (t >= 0) & (t <= maxd)
        np.minimum.at(d, ri[ok], t[ok])
    return d


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('body'); ap.add_argument('pose'); ap.add_argument('covers', nargs='+'); ap.add_argument('-o', '--out', required=True)
    a = ap.parse_args()
    pose = json.load(open(a.pose))
    body = posed_meshes(a.body, pose)
    if len(body) != 1:
        sys.exit('kroppsfilen ska ha exakt ett skinnat nät')
    B = body[0]
    grp = weld(B['pos'])
    ng = grp.max() + 1
    # Svetsad kropp (sömmar i UV-kartan har dubbla vertexar på samma plats) för normaler och strålar.
    GP = np.zeros((ng, 3)); np.add.at(GP, grp, B['pos']); GP /= np.bincount(grp, minlength=ng)[:, None]
    body_mesh = trimesh.Trimesh(GP, grp[B['idx']], process=False)
    N = body_mesh.vertex_normals.copy()
    body_ray = trimesh.ray.ray_triangle.RayMeshIntersector(body_mesh)
    need = np.zeros(ng)
    for spec in a.covers:
        parts = spec.split(':')
        path, gap, back = parts[0], float(parts[1]) if len(parts) > 1 else 0.005, float(parts[2]) if len(parts) > 2 else 0.02
        path, _, only = path.partition('#')  # fil.glb#nätnamn: bara det nätet (t.ex. hårkalotten, inte lösa slingor)
        cm = [c for c in posed_meshes(path, pose) if not only or c['name'] == only]
        cover = trimesh.util.concatenate([trimesh.Trimesh(c['pos'], c['idx'], process=False) for c in cm])
        cr = trimesh.ray.ray_triangle.RayMeshIntersector(cover)
        lo, hi = cover.bounds[0] - (back + gap + 0.02), cover.bounds[1] + (back + gap + 0.02)
        cand = np.where(np.all((GP > lo) & (GP < hi), axis=1))[0]
        p, n = GP[cand], N[cand]
        fwd = first_hit(cr, p - n * 1e-5, n, gap)
        has_f = np.isfinite(fwd)
        if has_f.any():
            # Inklämt plagg (hår mellan öra och huvud, klänning mellan arm och kropp): kroppen tar vid strax bakom plagget,
            # så plagget ligger inte utanpå den här huden. Hoppa över, annars trycks öron och armar ihop.
            f = np.where(has_f)[0]
            beyond = first_hit(body_ray, p[f] + n[f] * (fwd[f] + 5e-4)[:, None], n[f], 0.02)
            fwd[f[np.isfinite(beyond)]] = np.inf
        bwd = first_hit(cr, p + n * 1e-5, -n, back)
        has_b = np.isfinite(bwd)
        if has_b.any():
            # Strålen bakåt får inte gå ut genom kroppen (öra, finger, näsa) innan den träffar plagget.
            thick = first_hit(body_ray, p[has_b] - n[has_b] * 2e-4, -n[has_b], back + 0.01) + 2e-4
            bad = np.where(has_b)[0][bwd[has_b] > thick]
            bwd[bad] = np.inf
        m = np.zeros(len(cand))
        m = np.where(np.isfinite(fwd), np.maximum(m, gap - fwd), m)
        m = np.where(np.isfinite(bwd), np.maximum(m, gap + bwd), m)
        need[cand] = np.maximum(need[cand], m)
        print(f'{path}: {np.isfinite(bwd).sum()} hudpunkter igenom plagget (djupast {np.nanmax(np.where(np.isfinite(bwd), bwd, np.nan)) * 1000 if np.isfinite(bwd).any() else 0:.1f} mm), '
              f'{(np.isfinite(fwd) & ~np.isfinite(bwd)).sum()} närmare än {gap * 1000:.0f} mm')
    moved = need > 0
    print(f'drar in {moved.sum()} av {ng} hudpunkter, max {need.max() * 1000:.1f} mm, snitt {need[moved].mean() * 1000 if moved.any() else 0:.1f} mm')
    # Förflyttning i posen -> vilopose: d_vila = (sum w*M)^-1 d_pose per vertex (linjär skinning är linjär i positionen).
    D = (-need[:, None] * N)[grp]
    Db = np.einsum('vij,vj->vi', np.linalg.inv(B['lin']), D)
    newP = (B['bind'] + Db).astype(np.float32)
    j, binb = B['j'], B['bin']
    acc = j['accessors'][B['acc']]
    bv = j['bufferViews'][acc['bufferView']]
    start = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
    stride = bv.get('byteStride', 12)
    for i in range(len(newP)):
        binb[start + i * stride:start + i * stride + 12] = newP[i].tobytes()
    acc['min'] = newP.min(0).tolist(); acc['max'] = newP.max(0).tolist()
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    binb += b'\0' * (-len(binb) % 4)
    total = 12 + 8 + len(js) + 8 + len(binb)
    with open(a.out, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<I4s', len(js), b'JSON')); f.write(js)
        f.write(struct.pack('<I4s', len(binb), b'BIN\0')); f.write(bytes(binb))
    print('skrev', a.out)


if __name__ == '__main__':
    main()
