const C = document.getElementById("scene");
let motion, flight, target, picks;
let gl = C.getContext("webgl", { antialias: true, alpha: false });
const software = !gl,
  fallback = software ? C.getContext("2d") : null;
let polys = [],
  layer = 0;
if (software) {
  gl = new Proxy(
    {},
    {
      get: (_, k) =>
        k === "getShaderParameter" || k === "getProgramParameter"
          ? () => true
          : k === "getAttribLocation"
            ? () => 0
            : k === "getUniformLocation"
              ? () => 0
              : k.startsWith("create")
                ? () => ({})
                : () => {},
    },
  );
}
const VS = `attribute vec3 aPos;attribute vec3 aNorm;attribute vec2 aUV;uniform mat4 uMVP,uModel;varying vec3 vN,vP;varying vec2 vUV;void main(){vec4 p=uModel*vec4(aPos,1.);vP=p.xyz;vN=normalize(mat3(uModel)*aNorm);vUV=aUV;gl_Position=uMVP*vec4(aPos,1.);}`;
const FS = `precision mediump float;varying vec3 vN,vP;varying vec2 vUV;uniform vec3 uColor,uEye;uniform float uTex,uRough;uniform sampler2D uAtlas;uniform vec4 uRegion;void main(){vec3 n=normalize(vN);vec3 l=normalize(vec3(-.45,1.,.55));float d=max(dot(n,l),0.);vec3 c=uColor;if(uTex>.5&&vUV.x>=0.){c*=texture2D(uAtlas,uRegion.xy+vUV*uRegion.zw).rgb;}float spec=pow(max(dot(n,normalize(l+normalize(uEye-vP))),0.),22.)*(1.-uRough)*.32;float grain=fract(sin(dot(vP.xz,vec2(12.9898,78.233)))*43758.5453);float vign=.985+.015*grain;float rim=max(dot(n,normalize(vec3(.65,.7,-.5))),0.);vec3 outC=c*(vec3(.43,.46,.44)+d*vec3(.64,.57,.48)+rim*vec3(.09,.13,.12))*vign+spec*vec3(1.,.88,.65);float fog=smoothstep(13.,30.,length(uEye-vP));gl_FragColor=vec4(mix(outC,vec3(.043,.073,.055),fog*.72),1.);}`;
function sh(t, s) {
  let a = gl.createShader(t);
  gl.shaderSource(a, s);
  gl.compileShader(a);
  if (!gl.getShaderParameter(a, gl.COMPILE_STATUS))
    throw Error(gl.getShaderInfoLog(a));
  return a;
}
let prog = gl.createProgram();
gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
gl.linkProgram(prog);
if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
  throw Error(gl.getProgramInfoLog(prog));
gl.useProgram(prog);
let U = {};
for (let k of [
  "MVP",
  "Model",
  "Color",
  "Eye",
  "Tex",
  "Rough",
  "Atlas",
  "Region",
])
  U[k] = gl.getUniformLocation(prog, "u" + k);
let A = {};
for (let k of ["Pos", "Norm", "UV"]) A[k] = gl.getAttribLocation(prog, "a" + k);
gl.enable(gl.DEPTH_TEST);
gl.enable(gl.CULL_FACE);
gl.clearColor(0.039, 0.065, 0.05, 1);
const I = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  mul = (a, b) => {
    let o = new Array(16);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++)
        o[c * 4 + r] =
          a[r] * b[c * 4] +
          a[4 + r] * b[c * 4 + 1] +
          a[8 + r] * b[c * 4 + 2] +
          a[12 + r] * b[c * 4 + 3];
    return o;
  },
  T = (x, y, z) => {
    let a = I();
    a[12] = x;
    a[13] = y;
    a[14] = z;
    return a;
  },
  S = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1],
  RY = (a) => [
    Math.cos(a),
    0,
    -Math.sin(a),
    0,
    0,
    1,
    0,
    0,
    Math.sin(a),
    0,
    Math.cos(a),
    0,
    0,
    0,
    0,
    1,
  ],
  RX = (a) => [
    1,
    0,
    0,
    0,
    0,
    Math.cos(a),
    Math.sin(a),
    0,
    0,
    -Math.sin(a),
    Math.cos(a),
    0,
    0,
    0,
    0,
    1,
  ],
  sub = (a, b) => a.map((x, i) => x - b[i]),
  norm = (a) => {
    let l = Math.hypot(...a) || 1;
    return a.map((x) => x / l);
  },
  cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
function view(e, t) {
  let z = norm(sub(e, t)),
    x = norm(cross([0, 1, 0], z)),
    y = cross(z, x);
  return [
    x[0],
    y[0],
    z[0],
    0,
    x[1],
    y[1],
    z[1],
    0,
    x[2],
    y[2],
    z[2],
    0,
    -dot(x, e),
    -dot(y, e),
    -dot(z, e),
    1,
  ];
}
function perspective(f, a, n, q) {
  let s = 1 / Math.tan(f / 2);
  return [
    s / a,
    0,
    0,
    0,
    0,
    s,
    0,
    0,
    0,
    0,
    (q + n) / (n - q),
    -1,
    0,
    0,
    (2 * q * n) / (n - q),
    0,
  ];
}
function tr(m, p) {
  return [0, 1, 2, 3].map(
    (r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r],
  );
}
const vertices = [];
function face(p, n, uv) {
  for (let j of [0, 1, 2, 0, 2, 3])
    vertices.push(
      ...p[j],
      ...n,
      ...(uv
        ? [
            [0, 1],
            [1, 1],
            [1, 0],
            [0, 0],
          ][j]
        : [-1, -1]),
    );
}
function mesh() {
  let b = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
  let out = { b, n: vertices.length / 8 };
  vertices.length = 0;
  return out;
}
// cube, with printed face facing local +Z
face(
  [
    [-0.5, -0.5, 0.5],
    [0.5, -0.5, 0.5],
    [0.5, 0.5, 0.5],
    [-0.5, 0.5, 0.5],
  ],
  [0, 0, 1],
  true,
);
face(
  [
    [0.5, -0.5, -0.5],
    [-0.5, -0.5, -0.5],
    [-0.5, 0.5, -0.5],
    [0.5, 0.5, -0.5],
  ],
  [0, 0, -1],
);
face(
  [
    [0.5, -0.5, 0.5],
    [0.5, -0.5, -0.5],
    [0.5, 0.5, -0.5],
    [0.5, 0.5, 0.5],
  ],
  [1, 0, 0],
);
face(
  [
    [-0.5, -0.5, -0.5],
    [-0.5, -0.5, 0.5],
    [-0.5, 0.5, 0.5],
    [-0.5, 0.5, -0.5],
  ],
  [-1, 0, 0],
);
face(
  [
    [-0.5, 0.5, 0.5],
    [0.5, 0.5, 0.5],
    [0.5, 0.5, -0.5],
    [-0.5, 0.5, -0.5],
  ],
  [0, 1, 0],
);
face(
  [
    [-0.5, -0.5, -0.5],
    [0.5, -0.5, -0.5],
    [0.5, -0.5, 0.5],
    [-0.5, -0.5, 0.5],
  ],
  [0, -1, 0],
);
const cube = mesh();
// rounded octagonal table geometry; flat cylinder with 48 segments
function cylinder(N) {
  for (let i = 0; i < N; i++) {
    let a = (i * 2 * Math.PI) / N,
      b = ((i + 1) * 2 * Math.PI) / N,
      p = [Math.cos(a) * 0.5, Math.sin(a) * 0.5],
      q = [Math.cos(b) * 0.5, Math.sin(b) * 0.5];
    face(
      [
        [p[0], -0.5, p[1]],
        [p[0], 0.5, p[1]],
        [q[0], 0.5, q[1]],
        [q[0], -0.5, q[1]],
      ],
      norm([p[0] + q[0], 0, p[1] + q[1]]),
    );
    for (let v of [
      [0, 0.5, 0],
      [q[0], 0.5, q[1]],
      [p[0], 0.5, p[1]],
    ])
      vertices.push(...v, 0, 1, 0, -1, -1);
    for (let v of [
      [0, -0.5, 0],
      [p[0], -0.5, p[1]],
      [q[0], -0.5, q[1]],
    ])
      vertices.push(...v, 0, -1, 0, -1, -1);
  }
  return mesh();
}
const cyl = cylinder(software ? 24 : 64);
// Rounded low-poly character geometry, intentionally stylized.
const sphereFaces = [];
for (let r = 0; r < 8; r++)
  for (let c = 0; c < 12; c++) {
    let p = (a, b) => {
      let u = (a * Math.PI) / 8,
        v = (b * Math.PI) / 6;
      return [
        0.5 * Math.sin(u) * Math.cos(v),
        0.5 * Math.cos(u),
        0.5 * Math.sin(u) * Math.sin(v),
      ];
    };
    let pts = [p(r, c), p(r, c + 1), p(r + 1, c + 1), p(r + 1, c)];
    let n = norm(pts.reduce((a, b) => a.map((v, i) => v + b[i]), [0, 0, 0]));
    let winding = dot(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])), n);
    if (winding < 0) pts.reverse();
    sphereFaces.push([pts, n]);
    face(pts, n);
  }
const sphere = mesh();
const atlas = document.createElement("canvas");
atlas.width = 1024;
atlas.height = 1024;
let ctx = atlas.getContext("2d");
const tileCols = ["#b52e36", "#254f9e", "#20221e", "#bb8526"],
  colorNames = ["Red", "Blue", "Black", "Yellow"];
for (let k = 0; k < 54; k++) {
  let x = (k % 8) * 128,
    y = Math.floor(k / 8) * 144;
  let g = ctx.createLinearGradient(x, y, x + 128, y + 144);
  g.addColorStop(0, "#fff9e9");
  g.addColorStop(1, "#d8c7a1");
  ctx.fillStyle = g;
  ctx.fillRect(x, y, 128, 144);
  ctx.strokeStyle = "#b9a982";
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 7, y + 7, 114, 130);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (k < 52) {
    ctx.fillStyle = tileCols[Math.floor(k / 13)];
    ctx.font = "bold 83px Georgia";
    ctx.fillText(String((k % 13) + 1), x + 64, y + 66);
    ctx.beginPath();
    ctx.arc(x + 64, y + 116, 7, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = "#203a2f";
    ctx.font = k === 52 ? "75px Georgia" : "65px Georgia";
    ctx.fillText(k === 52 ? "✦" : "◇", x + 64, y + 70);
  }
}
let tex = gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D, tex);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
gl.uniform1i(U.Atlas, 0);
let VP, eye;
function softFace(m, pts, n, col, t = -1) {
  let world = pts.map((p) => tr(m, p));
  let normal = norm([
    m[0] * n[0] + m[4] * n[1] + m[8] * n[2],
    m[1] * n[0] + m[5] * n[1] + m[9] * n[2],
    m[2] * n[0] + m[6] * n[1] + m[10] * n[2],
  ]);
  let center = [0, 1, 2].map(
    (i) => world.reduce((sum, p) => sum + p[i], 0) / world.length,
  );
  if (dot(normal, sub(eye, center)) <= 0) return;
  let pp = world.map(proj),
    light = 0.48 + 0.52 * Math.max(0, dot(normal, norm([-0.45, 1, 0.55])));
  polys.push({
    pp,
    layer,
    depth: dot(sub(eye, center), norm(sub(eye, target))),
    col: col.map((v) => Math.round(255 * v * light)),
    t,
    light,
  });
}
function softwareMesh(mesh, m, col, t) {
  if (mesh === cube) {
    let a = 0.5;
    let f = [
      [
        [
          [-a, -a, a],
          [a, -a, a],
          [a, a, a],
          [-a, a, a],
        ],
        [0, 0, 1],
        t,
      ],
      [
        [
          [a, -a, -a],
          [-a, -a, -a],
          [-a, a, -a],
          [a, a, -a],
        ],
        [0, 0, -1],
        -1,
      ],
      [
        [
          [a, -a, a],
          [a, -a, -a],
          [a, a, -a],
          [a, a, a],
        ],
        [1, 0, 0],
        -1,
      ],
      [
        [
          [-a, -a, -a],
          [-a, -a, a],
          [-a, a, a],
          [-a, a, -a],
        ],
        [-1, 0, 0],
        -1,
      ],
      [
        [
          [-a, a, a],
          [a, a, a],
          [a, a, -a],
          [-a, a, -a],
        ],
        [0, 1, 0],
        -1,
      ],
      [
        [
          [-a, -a, -a],
          [a, -a, -a],
          [a, -a, a],
          [-a, -a, a],
        ],
        [0, -1, 0],
        -1,
      ],
    ];
    for (let [pts, n, tex] of f) softFace(m, pts, n, col, tex);
  } else if (mesh === sphere) {
    for (let [pts, n] of sphereFaces) softFace(m, pts, n, col);
  } else {
    let ring = Array.from({ length: 24 }, (_, i) => [
      Math.cos((i * Math.PI) / 12) * 0.5,
      Math.sin((i * Math.PI) / 12) * 0.5,
    ]);
    softFace(
      m,
      ring.map((p) => [p[0], 0.5, p[1]]),
      [0, 1, 0],
      col,
    );
    for (let i = 0; i < 24; i++) {
      let p = ring[i],
        q = ring[(i + 1) % 24];
      softFace(
        m,
        [
          [p[0], -0.5, p[1]],
          [p[0], 0.5, p[1]],
          [q[0], 0.5, q[1]],
          [q[0], -0.5, q[1]],
        ],
        norm([p[0] + q[0], 0, p[1] + q[1]]),
        col,
      );
    }
  }
}
function paint(dpi) {
  let f = fallback;
  f.setTransform(dpi, 0, 0, dpi, 0, 0);
  f.fillStyle = "#0a1512";
  f.fillRect(0, 0, C.clientWidth, C.clientHeight);
  polys.sort((a, b) => a.layer - b.layer || b.depth - a.depth);
  for (let o of polys) {
    let p = o.pp;
    if (
      p.some((q) => !Number.isFinite(q.x) || !Number.isFinite(q.y) || q.z > 1)
    )
      continue;
    f.beginPath();
    p.forEach((q, i) => (i ? f.lineTo(q.x, q.y) : f.moveTo(q.x, q.y)));
    f.closePath();
    f.fillStyle = `rgb(${o.col.join(",")})`;
    f.fill();
    if (o.t >= 0 && p.length === 4) {
      f.save();
      f.clip();
      let a = p[3],
        b = p[2],
        d = p[0];
      f.transform(
        (b.x - a.x) / 128,
        (b.y - a.y) / 128,
        (d.x - a.x) / 144,
        (d.y - a.y) / 144,
        a.x,
        a.y,
      );
      f.drawImage(
        atlas,
        (o.t % 8) * 128,
        Math.floor(o.t / 8) * 144,
        128,
        144,
        0,
        0,
        128,
        144,
      );
      f.restore();
    }
  }
  polys = [];
}
function drawMesh(mesh, m, col, t = -1, rough = 0.75) {
  if (software) {
    softwareMesh(mesh, m, col, t);
    return;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.b);
  for (let [key, size, off] of [
    ["Pos", 3, 0],
    ["Norm", 3, 12],
    ["UV", 2, 24],
  ]) {
    gl.enableVertexAttribArray(A[key]);
    gl.vertexAttribPointer(A[key], size, gl.FLOAT, false, 32, off);
  }
  gl.uniformMatrix4fv(U.Model, false, m);
  gl.uniformMatrix4fv(U.MVP, false, mul(VP, m));
  gl.uniform3fv(U.Color, col);
  gl.uniform1f(U.Rough, rough);
  gl.uniform1f(U.Tex, t >= 0 ? 1 : 0);
  if (t >= 0)
    gl.uniform4fv(U.Region, [
      ((t % 8) * 128 + 1) / 1024,
      (Math.floor(t / 8) * 144 + 1) / 1024,
      126 / 1024,
      142 / 1024,
    ]);
  gl.drawArrays(gl.TRIANGLES, 0, mesh.n);
}
const col = {
  wood: [0.3, 0.16, 0.075],
  wood2: [0.44, 0.25, 0.12],
  gold: [0.68, 0.48, 0.23],
  felt: [0.1, 0.3, 0.22],
  felt2: [0.12, 0.35, 0.25],
  floor: [0.085, 0.13, 0.105],
  ivory: [0.91, 0.82, 0.65],
  back: [0.73, 0.66, 0.5],
  dark: [0.12, 0.19, 0.14],
  shadow: [0.05, 0.11, 0.075],
};
let worldOffset = [0, 0, 0];
function obj(x, y, z, w, h, d, c, rot = 0, tilt = 0, t = -1, shape = cube) {
  let m = mul(
    T(x + worldOffset[0], y + worldOffset[1], z + worldOffset[2]),
    mul(RY(rot), mul(RX(tilt), S(w, h, d))),
  );
  drawMesh(shape, m, c, t);
  return m;
}
function local(seat, x, y, z) {
  let a = (seat * Math.PI) / 2;
  return [
    x * Math.cos(a) + z * Math.sin(a),
    y,
    -x * Math.sin(a) + z * Math.cos(a),
  ];
}
function part(seat, x, y, z, w, h, d, c, tilt = 0, t = -1) {
  let p = local(seat, x, y, z);
  return obj(...p, w, h, d, c, (seat * Math.PI) / 2, tilt, t);
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const people = [
  {
    shirt: [0.21, 0.33, 0.3],
    skin: [0.74, 0.53, 0.37],
    hair: [0.13, 0.09, 0.06],
  },
  {
    shirt: [0.26, 0.35, 0.49],
    skin: [0.8, 0.58, 0.41],
    hair: [0.16, 0.12, 0.09],
  },
  {
    shirt: [0.48, 0.23, 0.19],
    skin: [0.66, 0.43, 0.3],
    hair: [0.09, 0.08, 0.06],
  },
  {
    shirt: [0.35, 0.4, 0.24],
    skin: [0.84, 0.65, 0.48],
    hair: [0.3, 0.19, 0.1],
  },
];
function person(s, variant, active = false) {
  let a = people[variant % 4],
    rot = (s * Math.PI) / 2;
  const P = (x, y, z, w, h, d, c, shape = sphere, tilt = 0) =>
    obj(...local(s, x, y, z), w, h, d, c, rot, tilt, -1, shape);
  let sway = active ? Math.sin(performance.now() / 550) * 0.025 : 0;
  // seated legs, torso, tailored shoulders, arms reaching toward the table
  for (let x of [-0.34, 0.34]) {
    P(x, -0.57, 5.17, 0.45, 0.44, 1.02, [0.15, 0.18, 0.17]);
    P(x, -1.08, 4.85, 0.34, 0.72, 0.35, [0.15, 0.18, 0.17]);
    P(x, -1.72, 4.59, 0.38, 0.24, 0.64, [0.11, 0.08, 0.06]);
  }
  P(0, 0.02, 5.35, 0.99, 1.18, 0.59, a.shirt);
  P(0, 0.3, 5.32, 1.13, 0.56, 0.6, a.shirt);
  P(0, 0.58, 5.3, 0.24, 0.24, 0.25, a.skin);
  P(0, 0.89 + sway, 5.28, 0.56, 0.7, 0.53, a.skin);
  P(0, 1.08 + sway, 5.32, 0.59, 0.41, 0.56, a.hair);
  P(0, 0.89 + sway, 5.53, 0.55, 0.54, 0.16, a.hair);
  for (let x of [-0.29, 0.29])
    P(x, 0.88 + sway, 5.28, 0.12, 0.18, 0.12, a.skin);
  P(0, 0.86 + sway, 5.0, 0.13, 0.14, 0.12, a.skin);
  for (let x of [-0.12, 0.12])
    P(x, 0.95 + sway, 5.021, 0.048, 0.047, 0.027, [0.1, 0.08, 0.06]);
  for (let x of [-0.55, 0.55]) {
    P(x, 0.12, 5.12, 0.32, 0.78, 0.33, a.shirt, sphere, -0.27);
    let event =
      motion?.seat === s ? motion : flight?.seat === s ? flight : null;
    let reach =
      active && x > 0 && event
        ? Math.sin(
            Math.PI * clamp((performance.now() - event.start) / 460, 0, 1),
          ) * 0.45
        : 0;
    P(
      x,
      0.02 + reach * 0.18,
      4.75 - reach * 0.55,
      0.28,
      0.3,
      0.7 + reach * 0.6,
      a.shirt,
    );
    P(x, 0.04 + reach * 0.35, 4.4 - reach, 0.24, 0.18, 0.34, a.skin);
  }
}
function proj(p) {
  let q = tr(VP, p);
  return {
    x: ((q[0] / q[3]) * 0.5 + 0.5) * C.clientWidth,
    y: (0.5 - (q[1] / q[3]) * 0.5) * C.clientHeight,
    z: q[2] / q[3],
  };
}
function hit(kind, id, m) {
  let pts = [];
  for (let x of [-0.5, 0.5])
    for (let y of [-0.5, 0.5])
      for (let z of [-0.5, 0.5]) pts.push(proj(tr(m, [x, y, z])));
  picks.push({
    kind,
    id,
    x0: Math.min(...pts.map((p) => p.x)),
    x1: Math.max(...pts.map((p) => p.x)),
    y0: Math.min(...pts.map((p) => p.y)),
    y1: Math.max(...pts.map((p) => p.y)),
    z: Math.min(...pts.map((p) => p.z)),
  });
}
function tile(seat, x, y, z, t, flat = false, selected = false, click = null) {
  let p = local(seat, x, y + (selected ? 0.16 : 0), z),
    rot = (seat * Math.PI) / 2;
  if (
    flat &&
    flight &&
    flight.seat === seat &&
    flight.index === click?.stackIndex
  ) {
    let a = Math.min(1, (performance.now() - flight.start) / 420);
    if (a < 1) {
      let f = 1 - a;
      p = [
        p[0] * a + flight.from[0] * f,
        p[1] * a + flight.from[1] * f + Math.sin(a * Math.PI) * 0.65,
        p[2] * a + flight.from[2] * f,
      ];
    } else flight = null;
  }
  if (!flat && motion && motion.seat === seat && motion.id === click?.id) {
    let a = Math.min(1, (performance.now() - motion.start) / 460);
    if (a < 1) {
      let f = 1 - a;
      p = [
        p[0] * a + motion.from[0] * f,
        p[1] * a + motion.from[1] * f + Math.sin(a * Math.PI) * 0.55,
        p[2] * a + motion.from[2] * f,
      ];
    } else motion = null;
  }
  let m = obj(
    ...p,
    0.43,
    0.62,
    0.13,
    t === null ? col.back : [1, 1, 1],
    rot,
    flat ? -Math.PI / 2 : 0,
    t === null ? 53 : t,
  );
  if (click && click.kind !== "hidden") hit(click.kind, click.id, m);
  return m;
}
function visible(t) {
  return t === undefined || t === null
    ? null
    : t >= 104
      ? 52
      : Math.floor(t / 2);
}
function drawScene({
  game,
  rooms,
  mode,
  angle,
  dist,
  elev,
  focus,
  drawing,
  throwing,
}) {
  target = focus;
  motion = drawing;
  flight = throwing;
  let dpi = Math.min(devicePixelRatio || 1, 1.5),
    w = Math.round(C.clientWidth * dpi),
    h = Math.round(C.clientHeight * dpi);
  if (C.width !== w || C.height !== h) {
    C.width = w;
    C.height = h;
  }
  gl.viewport(0, 0, w, h);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  eye = [
    target[0] + Math.sin(angle) * Math.cos(elev) * dist,
    target[1] + Math.sin(elev) * dist,
    target[2] + Math.cos(angle) * Math.cos(elev) * dist,
  ];
  VP = mul(perspective(Math.PI / 4, w / h, 0.1, 60), view(eye, target));
  gl.uniform3fv(U.Eye, eye);
  picks = [];
  layer = 0;
  // room: flooring, wall panels, warm metallic seams
  obj(0, -2.08, 0, 28, 0.2, 28, col.floor);
  for (let j = -8; j <= 8; j++)
    obj(j * 1.4, -1.96, 0, 0.018, 0.012, 24, [0.14, 0.19, 0.14]);
  for (let j = -8; j <= 8; j++)
    obj(0, -1.96, j * 1.4, 24, 0.012, 0.018, [0.12, 0.17, 0.13]);
  for (let j = -3; j <= 3; j++) {
    obj(j * 3, -0.2, -9, 2.93, 4, 0.15, [0.1, 0.17, 0.12]);
    obj(j * 3 - 1.45, -0.2, -8.89, 0.035, 4, 0.035, col.gold);
  }
  if (mode === "lobby") {
    for (let i = 0; i < rooms.length; i++) {
      worldOffset = [((i % 2) - 0.5) * 12, 0, (Math.floor(i / 2) - 0.5) * 12];
      layer = 1;
      obj(0, -1.64, 0, 3.6, 0.25, 3.6, col.wood, 0, 0, -1, cyl);
      obj(0, -0.91, 0, 1.45, 1.5, 1.45, col.wood2, 0, 0, -1, cyl);
      obj(0, -0.24, 0, 10.15, 0.42, 10.15, col.wood, 0, 0, -1, cyl);
      obj(0, 0.02, 0, 9.9, 0.08, 9.9, col.gold, 0, 0, -1, cyl);
      obj(0, 0.085, 0, 9.5, 0.06, 9.5, col.felt, 0, 0, -1, cyl);
      for (let s = 0; s < 4; s++) {
        part(s, 0, -0.91, 5.35, 2.2, 0.28, 1.65, col.wood2);
        part(s, 0, -0.68, 5.35, 1.96, 0.23, 1.43, col.dark);
        part(s, 0, -0.12, 6.05, 2.15, 1.62, 0.2, col.wood2);
        part(s, 0, -0.05, 5.91, 1.92, 1.32, 0.16, [0.16, 0.28, 0.19]);
        if (s < rooms[i].bots) person(s, s + i);
        part(s, 0, 0.34, 3.55, 3.7, 0.48, 0.49, col.wood2);
      }
      for (let k = 0; k < 12; k++)
        tile(
          0,
          ((k % 4) - 1.5) * 0.51,
          0.18 + Math.floor(k / 4) * 0.14,
          0,
          null,
          true,
        );
    }
    worldOffset = [0, 0, 0];
    if (software) paint(dpi);
    return { picks, motion: null, flight: null };
  }
  layer = 1;
  // round table with pedestal, layered walnut and brass edge
  obj(0, -1.64, 0, 3.6, 0.25, 3.6, col.wood, 0, 0, -1, cyl);
  obj(0, -0.91, 0, 1.45, 1.5, 1.45, col.wood2, 0, 0, -1, cyl);
  obj(0, -0.24, 0, 10.15, 0.42, 10.15, col.wood, 0, 0, -1, cyl);
  obj(0, -0.015, 0, 10.02, 0.045, 10.02, col.gold, 0, 0, -1, cyl);
  obj(0, 0.035, 0, 9.78, 0.065, 9.78, col.wood2, 0, 0, -1, cyl);
  obj(0, 0.085, 0, 9.22, 0.045, 9.22, col.felt, 0, 0, -1, cyl);
  obj(0, 0.113, 0, 9.04, 0.013, 9.04, [0.3, 0.39, 0.25], 0, 0, -1, cyl);
  obj(0, 0.122, 0, 8.99, 0.012, 8.99, col.felt2, 0, 0, -1, cyl);
  // chairs and racks
  for (let s = 0; s < 4; s++) {
    layer = 1;
    part(s, 0, -0.91, 5.35, 2.2, 0.28, 1.65, col.wood2);
    part(s, 0, -0.68, 5.35, 1.96, 0.23, 1.43, col.dark);
    part(s, 0, -0.12, 6.05, 2.15, 1.62, 0.2, col.wood2);
    part(s, 0, -0.05, 5.91, 1.92, 1.32, 0.16, [0.16, 0.28, 0.19]);
    for (let x of [-0.85, 0.85])
      for (let z of [4.76, 5.91])
        part(s, x, -1.47, z, 0.15, 0.95, 0.15, col.wood);
    if (s !== 0) {
      person(s, s, game && !game.ended && game.turn === s);
    }
    layer = 2;
    if (s !== 0) {
      part(s, 0, 0.18, 3.52, 4.05, 0.14, 0.85, col.wood2);
      part(s, 0, 0.46, 3.17, 4.05, 0.63, 0.13, col.wood);
      part(s, 0, 0.48, 3.42, 4.05, 0.12, 0.4, col.wood2);
      part(s, 0, 0.23, 3.85, 4.05, 0.11, 0.35, col.wood2);
      part(s, 0, 0.24, 4.03, 4.05, 0.07, 0.07, col.gold);
      part(s, 0, 0.48, 3.59, 4.05, 0.07, 0.07, col.gold);
      for (let x of [-2.06, 2.06])
        part(s, x, 0.34, 3.55, 0.1, 0.4, 0.81, col.wood);
    }
    layer = 3;
    if (s !== 0)
      for (let i = 0; i < game.hands[s].length; i++) {
        const r = Math.floor(i / 8),
          c = i % 8;
        tile(
          s,
          (c - 3.5) * 0.475,
          r === 0 ? 0.92 : 0.49,
          r === 0 ? 3.35 : 3.8,
          null,
          false,
          false,
          { kind: "hidden", id: i },
        );
      }
    if (game) {
      let d = game.discards[s];
      for (let i = 0; i < d.length; i++) {
        let pos = discardPosition(i, d.length);
        let m = tile(
          s,
          ...pos,
          visible(d[i]),
          true,
          false,
          i === d.length - 1
            ? { kind: "discardPile", id: s, stackIndex: i }
            : null,
        );
      }
    }
  }
  layer = 3;
  // stock arranged in physical stacks of five, center indicator separate
  let count = game ? game.stock.length : 48;
  for (let i = 0; i < count; i++) {
    let p = Math.floor(i / 5),
      level = i % 5;
    tile(
      0,
      ((p % 5) - 2) * 0.51,
      0.18 +
        level * 0.14 +
        (i === count - 1 && game?.turn === 0 && game.phase === "draw"
          ? 0.07 + 0.035 * Math.sin(performance.now() / 230)
          : 0),
      (Math.floor(p / 5) - 0.5) * 0.74,
      null,
      true,
      false,
      { kind: "stock", id: i },
    );
  }
  if (game && game.indicator != null) {
    tile(0, 1.75, 0.22, 0.0, visible(game.indicator), true);
  }
  if (software) paint(dpi);
  return { picks, motion, flight };
}
function discardPosition(i, count) {
  if (i === count - 1) return [2.25, 0.2, 2.1];
  let r = i % 3,
    c = Math.floor(i / 3);
  return [
    1.12 - (c % 4) * 0.49,
    0.2 + r * 0.13 + Math.floor(c / 4) * 0.39,
    2.55,
  ];
}
export {
  C,
  local,
  visible,
  proj,
  drawScene,
  discardPosition,
  clamp,
  tileCols,
  colorNames,
};
