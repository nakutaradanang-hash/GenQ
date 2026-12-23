import * as THREE from 'three';

/**
 * Pure ASCII FBX 7.4 exporter for Three.js mesh hierarchies so exported `.fbx` files
 * open cleanly in Blender, Unity, Unreal, and standard 3D viewers without external servers.
 */
export function exportObjectToFbxAscii(root: THREE.Object3D, sceneName = 'KarsaScene'): string {
  root.updateMatrixWorld(true);

  const verts: number[] = [];
  const norms: number[] = [];
  const indices: number[] = [];
  let vertexOffset = 0;

  const vTmp = new THREE.Vector3();
  const nTmp = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
    const geom = obj.geometry as THREE.BufferGeometry;
    const posAttr = geom.getAttribute('position');
    if (!posAttr) return;

    const normAttr = geom.getAttribute('normal');
    normalMatrix.getNormalMatrix(obj.matrixWorld);

    for (let i = 0; i < posAttr.count; i++) {
      vTmp.fromBufferAttribute(posAttr, i).applyMatrix4(obj.matrixWorld);
      verts.push(Number(vTmp.x.toFixed(4)), Number(vTmp.y.toFixed(4)), Number(vTmp.z.toFixed(4)));
      if (normAttr) {
        nTmp.fromBufferAttribute(normAttr, i).applyMatrix3(normalMatrix).normalize();
        norms.push(Number(nTmp.x.toFixed(4)), Number(nTmp.y.toFixed(4)), Number(nTmp.z.toFixed(4)));
      }
    }

    const indexAttr = geom.getIndex();
    if (indexAttr) {
      for (let i = 0; i + 2 < indexAttr.count; i += 3) {
        const a = indexAttr.getX(i) + vertexOffset;
        const b = indexAttr.getX(i + 1) + vertexOffset;
        const c = indexAttr.getX(i + 2) + vertexOffset;
        indices.push(a, b, -c - 1);
      }
    } else {
      for (let i = 0; i + 2 < posAttr.count; i += 3) {
        const a = i + vertexOffset;
        const b = i + 1 + vertexOffset;
        const c = i + 2 + vertexOffset;
        indices.push(a, b, -c - 1);
      }
    }

    vertexOffset += posAttr.count;
  });

  const safeName = sceneName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'KarsaScene';
  const hasNormals = norms.length === verts.length && norms.length > 0;

  return `; FBX 7.4.0 project file
; Generated offline by Karsa Studio
FBXHeaderExtension:  {
  FBXHeaderVersion: 1003
  FBXVersion: 7400
}
Definitions:  {
  Version: 100
  Count: 2
  ObjectType: "Model" {
    Count: 1
  }
  ObjectType: "Geometry" {
    Count: 1
  }
}
Objects:  {
  Geometry: 100001, "Geometry::${safeName}", "Mesh" {
    Vertices: *${verts.length} {
      a: ${verts.join(',')}
    }
    PolygonVertexIndex: *${indices.length} {
      a: ${indices.join(',')}
    }
    GeometryVersion: 124${hasNormals ? `
    LayerElementNormal: 0 {
      Version: 101
      Name: ""
      MappingInformationType: "ByVertice"
      ReferenceInformationType: "Direct"
      Normals: *${norms.length} {
        a: ${norms.join(',')}
      }
    }` : ''}
  }
  Model: 100002, "Model::${safeName}", "Mesh" {
    Version: 232
    Properties70:  {
      P: "ScalingMax", "Vector3D", "Vector", "",0,0,0
    }
  }
}
Connections:  {
  C: "OO",100002,0
  C: "OO",100001,100002
}
`;
}
