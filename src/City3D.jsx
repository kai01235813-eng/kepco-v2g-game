import { Suspense, memo, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Html, useGLTF } from '@react-three/drei';
import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────
// City3D — 기존 2D CitySim 을 대체하는 귀엽고 밝은 로폴리 3D 도시 씬.
//
//  · App.jsx 의 cars(x,y 0~100%), stations(x,y), stability 를 그대로 받아
//    퍼센트 좌표를 3D 월드 좌표로 매핑한다 (게임 로직은 손대지 않음).
//  · 지형/도로/건물/EV/충전소는 절차적 로폴리로 그리드에 정확히 정렬.
//  · 분위기용 나무·꽃은 Kenney Nature Kit GLB 를 로드해 흩뿌린다.
// ─────────────────────────────────────────────────────────────────────────

// 2D 레이아웃과 동일한 차선 좌표 (App.jsx 와 일치시켜야 함)
const H_LANES = [22, 38, 57, 78];
const V_LANES = [16, 37, 61, 83];

const SPAN = 13; // 퍼센트(0~100) → 월드 좌표 반경
const pctToWorld = (p) => ((p - 50) / 50) * SPAN;
const ROAD_W = 1.7;

const TREE_MODELS = [
  '/models/tree_default.glb',
  '/models/tree_blocks.glb',
  '/models/tree_cone.glb',
  '/models/tree_pineDefaultA.glb',
  '/models/tree_palmDetailedShort.glb'
];
const FLOWER_MODELS = [
  '/models/flower_redA.glb',
  '/models/flower_yellowA.glb',
  '/models/flower_purpleA.glb',
  '/models/mushroom_redGroup.glb'
];
[...TREE_MODELS, ...FLOWER_MODELS, '/models/statue_obelisk.glb'].forEach((m) => {
  try {
    useGLTF.preload(m);
  } catch (_) {
    /* noop */
  }
});

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// 도로 위 지점인지 (나무/건물 배치 회피용)
function onRoad(x, z, margin = 0.6) {
  const half = ROAD_W / 2 + margin;
  for (const vx of V_LANES) if (Math.abs(x - pctToWorld(vx)) < half) return true;
  for (const hz of H_LANES) if (Math.abs(z - pctToWorld(hz)) < half) return true;
  return false;
}

// ─────────── GLB 프롭 (나무/꽃) ───────────
function GlbProp({ url, position, scale = 1, rotation = 0 }) {
  const { scene } = useGLTF(url);
  const cloned = useMemo(() => {
    const c = scene.clone(true);
    c.traverse((o) => {
      if (o.isMesh) {
        // 식생은 그림자 연산에서 제외 (성능)
        o.castShadow = false;
        o.receiveShadow = false;
      }
    });
    return c;
  }, [scene]);
  return (
    <primitive object={cloned} position={position} scale={scale} rotation={[0, rotation, 0]} />
  );
}

// 분위기용 식생 — 블록 안쪽에만 흩뿌림
function Vegetation() {
  const items = useMemo(() => {
    const rng = makeRng(20351203);
    const out = [];
    let guard = 0;
    while (out.length < 18 && guard < 4000) {
      guard += 1;
      const x = (rng() - 0.5) * 2 * (SPAN - 0.5);
      const z = (rng() - 0.5) * 2 * (SPAN - 0.5);
      if (onRoad(x, z, 0.9)) continue;
      const isFlower = rng() < 0.4;
      const pool = isFlower ? FLOWER_MODELS : TREE_MODELS;
      const url = pool[Math.floor(rng() * pool.length)];
      const scale = isFlower ? 0.6 + rng() * 0.3 : 0.85 + rng() * 0.55;
      out.push({ url, position: [x, 0, z], scale, rotation: rng() * Math.PI * 2 });
    }
    return out;
  }, []);
  return (
    <group>
      {items.map((it, i) => (
        <GlbProp key={i} {...it} />
      ))}
    </group>
  );
}

// ─────────── 도로 그리드 ───────────
function Roads() {
  const len = SPAN * 2 + 1.5;
  return (
    <group position={[0, 0.02, 0]}>
      {V_LANES.map((vx) => {
        const x = pctToWorld(vx);
        return (
          <group key={`v${vx}`}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, 0, 0]} receiveShadow>
              <planeGeometry args={[ROAD_W, len]} />
              <meshStandardMaterial color="#5d6470" roughness={0.95} />
            </mesh>
            {/* 중앙 점선 */}
            {Array.from({ length: 11 }).map((_, i) => (
              <mesh
                key={i}
                rotation={[-Math.PI / 2, 0, 0]}
                position={[x, 0.01, -SPAN + i * (len / 11) + 0.4]}
              >
                <planeGeometry args={[0.12, 0.7]} />
                <meshStandardMaterial color="#f7d774" emissive="#f7d774" emissiveIntensity={0.25} />
              </mesh>
            ))}
          </group>
        );
      })}
      {H_LANES.map((hz) => {
        const z = pctToWorld(hz);
        return (
          <group key={`h${hz}`}>
            <mesh rotation={[-Math.PI / 2, 0, Math.PI / 2]} position={[0, 0, z]} receiveShadow>
              <planeGeometry args={[ROAD_W, len]} />
              <meshStandardMaterial color="#5d6470" roughness={0.95} />
            </mesh>
            {Array.from({ length: 11 }).map((_, i) => (
              <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[-SPAN + i * (len / 11) + 0.4, 0.01, z]}>
                <planeGeometry args={[0.7, 0.12]} />
                <meshStandardMaterial color="#f7d774" emissive="#f7d774" emissiveIntensity={0.25} />
              </mesh>
            ))}
          </group>
        );
      })}
    </group>
  );
}

// ─────────── 귀여운 건물 ───────────
function CuteBuilding({ position, w = 1.8, d = 1.8, h = 2.4, color = '#7cc8ff', roof = '#ef6f6f', label }) {
  const winRows = Math.max(1, Math.floor(h / 0.9));
  const winCols = Math.max(1, Math.floor(w / 0.7));
  return (
    <group position={position}>
      <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, h, d]} />
        <meshStandardMaterial color={color} flatShading roughness={0.7} />
      </mesh>
      {/* 지붕 */}
      <mesh position={[0, h + 0.18, 0]} castShadow>
        <boxGeometry args={[w + 0.18, 0.36, d + 0.18]} />
        <meshStandardMaterial color={roof} flatShading roughness={0.6} />
      </mesh>
      {/* 창문 (앞면) */}
      {Array.from({ length: winRows }).map((_, r) =>
        Array.from({ length: winCols }).map((_, c) => (
          <mesh
            key={`${r}-${c}`}
            position={[
              -w / 2 + 0.35 + c * (w - 0.55) / Math.max(1, winCols - 1 || 1),
              0.6 + r * 0.8,
              d / 2 + 0.01
            ]}
          >
            <planeGeometry args={[0.32, 0.42]} />
            <meshStandardMaterial color="#fff3b0" emissive="#ffe27a" emissiveIntensity={0.7} />
          </mesh>
        ))
      )}
      {label && (
        <Html position={[0, h + 0.7, 0]} center distanceFactor={18} occlude={false}>
          <div
            style={{
              padding: '2px 8px',
              borderRadius: 9999,
              background: 'rgba(2,6,23,0.72)',
              border: '1px solid rgba(125,200,255,0.5)',
              color: '#e6f6ff',
              fontSize: 12,
              fontWeight: 600,
              whiteSpace: 'nowrap',
              fontFamily: 'Inter, sans-serif',
              transform: 'translateY(-4px)'
            }}
          >
            {label}
          </div>
        </Html>
      )}
    </group>
  );
}

function District() {
  return (
    <group>
      {/* 상점가 (좌상) */}
      <CuteBuilding position={[-8.5, 0, -7.6]} w={2.4} d={1.8} h={1.8} color="#ffb86b" roof="#d9534f" label="상점가" />
      <CuteBuilding position={[-6.0, 0, -8.4]} w={1.4} d={1.4} h={1.4} color="#ffd36b" roof="#e08e3c" />
      {/* 아파트단지 (우상) */}
      <CuteBuilding position={[8.4, 0, -6.4]} w={1.8} d={1.8} h={4.2} color="#8fd3ff" roof="#4a90d9" label="아파트단지" />
      <CuteBuilding position={[6.3, 0, -8.0]} w={1.5} d={1.5} h={3.4} color="#a6e3ff" roof="#4a90d9" />
      <CuteBuilding position={[9.6, 0, -8.6]} w={1.4} d={1.4} h={2.8} color="#bfe9ff" roof="#4a90d9" />
      {/* 학교 (좌하) */}
      <CuteBuilding position={[-7.8, 0, 7.4]} w={3.0} d={1.8} h={1.6} color="#ffe08a" roof="#c0573e" label="학교" />
      {/* 일반 주택들 */}
      <CuteBuilding position={[-3.2, 0, 4.0]} w={1.3} d={1.3} h={1.3} color="#b6e88a" roof="#7cb342" />
      <CuteBuilding position={[0.0, 0, -1.0]} w={1.4} d={1.4} h={1.6} color="#ffafcc" roof="#e05780" />
      <CuteBuilding position={[4.0, 0, 4.2]} w={1.3} d={1.3} h={1.4} color="#c3b0ff" roof="#7a5cd9" />
      <CuteBuilding position={[-3.0, 0, -2.0]} w={1.2} d={1.2} h={1.2} color="#9ee6d0" roof="#3aa088" />
    </group>
  );
}

// ─────────── 호수공원 (우하) ───────────
function LakePark() {
  return (
    <group position={[7.8, 0, 8.0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]} receiveShadow>
        <circleGeometry args={[2.6, 40]} />
        <meshStandardMaterial color="#4fc3e8" roughness={0.25} metalness={0.1} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[2.6, 3.0, 40]} />
        <meshStandardMaterial color="#7cb342" />
      </mesh>
      <Html position={[0, 1.4, 0]} center distanceFactor={18} occlude={false}>
        <div
          style={{
            padding: '2px 8px',
            borderRadius: 9999,
            background: 'rgba(2,6,23,0.72)',
            border: '1px solid rgba(80,220,170,0.5)',
            color: '#dffaef',
            fontSize: 12,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            fontFamily: 'Inter, sans-serif'
          }}
        >
          호수공원
        </div>
      </Html>
    </group>
  );
}

// ─────────── 충전소 ───────────
function ChargingStation({ position }) {
  const ringRef = useRef();
  useFrame((state) => {
    if (ringRef.current) {
      const t = state.clock.elapsedTime;
      const s = 1 + Math.sin(t * 2.4) * 0.12;
      ringRef.current.scale.set(s, s, s);
      ringRef.current.material.opacity = 0.45 + Math.sin(t * 2.4) * 0.2;
    }
  });
  return (
    <group position={position}>
      {/* 충전 패드 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} receiveShadow>
        <circleGeometry args={[0.95, 32]} />
        <meshStandardMaterial color="#11324a" />
      </mesh>
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
        <ringGeometry args={[0.65, 0.92, 32]} />
        <meshStandardMaterial color="#22d3ee" emissive="#22d3ee" emissiveIntensity={1.1} transparent opacity={0.5} />
      </mesh>
      {/* 기둥 */}
      <mesh position={[0, 0.7, -0.35]} castShadow>
        <boxGeometry args={[0.42, 1.4, 0.3]} />
        <meshStandardMaterial color="#e9eef5" flatShading roughness={0.5} />
      </mesh>
      {/* 화면 */}
      <mesh position={[0, 1.05, -0.18]}>
        <boxGeometry args={[0.32, 0.42, 0.05]} />
        <meshStandardMaterial color="#0c1a2c" emissive="#22d3ee" emissiveIntensity={0.6} />
      </mesh>
      {/* 캐노피 */}
      <mesh position={[0, 1.55, -0.1]} castShadow>
        <boxGeometry args={[1.4, 0.16, 1.0]} />
        <meshStandardMaterial color="#34c1ff" flatShading roughness={0.4} />
      </mesh>
      <mesh position={[0.55, 1.0, 0.35]}>
        <cylinderGeometry args={[0.05, 0.05, 0.9, 8]} />
        <meshStandardMaterial color="#9fb3c8" />
      </mesh>
    </group>
  );
}

// ─────────── 귀여운 EV ───────────
function CuteCar({ color }) {
  return (
    <group>
      <group position={[0, 0.28, 0]}>
        {/* 차체 */}
        <mesh position={[0, 0.18, 0]} castShadow>
          <boxGeometry args={[0.95, 0.42, 0.6]} />
          <meshStandardMaterial color={color} flatShading roughness={0.45} metalness={0.1} />
        </mesh>
        {/* 캐빈 */}
        <mesh position={[-0.05, 0.52, 0]} castShadow>
          <boxGeometry args={[0.5, 0.34, 0.52]} />
          <meshStandardMaterial color="#eaf6ff" flatShading roughness={0.35} />
        </mesh>
        {/* 앞유리 */}
        <mesh position={[0.18, 0.52, 0]}>
          <boxGeometry args={[0.16, 0.26, 0.46]} />
          <meshStandardMaterial color="#2a3b52" metalness={0.3} roughness={0.2} />
        </mesh>
        {/* 헤드라이트 */}
        <mesh position={[0.49, 0.2, 0.18]}>
          <boxGeometry args={[0.04, 0.1, 0.12]} />
          <meshStandardMaterial color="#fff7d6" emissive="#fff2a8" emissiveIntensity={0.8} />
        </mesh>
        <mesh position={[0.49, 0.2, -0.18]}>
          <boxGeometry args={[0.04, 0.1, 0.12]} />
          <meshStandardMaterial color="#fff7d6" emissive="#fff2a8" emissiveIntensity={0.8} />
        </mesh>
        {/* 바퀴 */}
        {[
          [0.32, 0, 0.32],
          [0.32, 0, -0.32],
          [-0.32, 0, 0.32],
          [-0.32, 0, -0.32]
        ].map((p, i) => (
          <mesh key={i} position={[p[0], p[1], p[2]]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.16, 0.16, 0.12, 14]} />
            <meshStandardMaterial color="#26303d" flatShading />
          </mesh>
        ))}
      </group>
    </group>
  );
}

// 충전 중 표시 — 머리 위 번개 + 바닥 충전 링 (명확하게)
function ChargeFx() {
  const boltRef = useRef();
  const ringRef = useRef();
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (boltRef.current) {
      boltRef.current.position.y = 1.3 + Math.sin(t * 4) * 0.1;
      boltRef.current.rotation.y = t * 2.5;
    }
    if (ringRef.current) {
      const s = 1 + Math.sin(t * 3) * 0.18;
      ringRef.current.scale.set(s, s, s);
    }
  });
  return (
    <group>
      {/* 머리 위 번개 */}
      <mesh ref={boltRef} position={[0, 1.3, 0]}>
        <octahedronGeometry args={[0.24, 0]} />
        <meshStandardMaterial color="#ffe27a" emissive="#ffcf2e" emissiveIntensity={1.8} toneMapped={false} />
      </mesh>
      {/* 바닥 충전 링 */}
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.07, 0]}>
        <ringGeometry args={[0.5, 0.72, 28]} />
        <meshStandardMaterial color="#22d3ee" emissive="#22d3ee" emissiveIntensity={1.3} transparent opacity={0.75} toneMapped={false} />
      </mesh>
    </group>
  );
}

// 차량 무리 — App 의 cars 데이터를 따라 부드럽게 이동
function CarFleet({ carsRef }) {
  const groupRefs = useRef({});
  const fxRefs = useRef({});
  const seeded = useRef({});

  // 초기 14대 슬롯 (id 안정성을 위해 최대 슬롯 수만큼 미리 생성)
  const slots = useMemo(() => Array.from({ length: 16 }, (_, i) => i), []);
  const palette = ['#7cc8ff', '#9be08a', '#ffaecf', '#ffd36b', '#c3b0ff', '#7ce0d0'];

  useFrame((state, delta) => {
    const cars = carsRef.current || [];
    const dt = Math.min(delta, 0.1); // 프레임 끊김 시 과도한 점프 방지
    cars.forEach((car, idx) => {
      const g = groupRefs.current[idx];
      if (!g) return;
      const tx = pctToWorld(car.x);
      const tz = pctToWorld(car.y);
      // 처음 등장 시 목표 위치로 스냅 (중앙에서 미끄러지는 현상 방지)
      if (!seeded.current[idx]) {
        g.position.x = tx;
        g.position.z = tz;
        seeded.current[idx] = true;
      }
      const px = g.position.x;
      const pz = g.position.z;
      // 프레임레이트 독립 지수 감쇠 (외부 함수 의존 없이 직접 구현)
      const kMove = 1 - Math.exp(-6 * dt);
      g.position.x = px + (tx - px) * kMove;
      g.position.z = pz + (tz - pz) * kMove;
      // 실제 이동 방향으로 부드럽게 회전 (모델 정면 = +x)
      const dx = g.position.x - px;
      const dz = g.position.z - pz;
      if (dx * dx + dz * dz > 1e-6) {
        const targetAngle = Math.atan2(-dz, dx);
        let diff = targetAngle - g.rotation.y;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff)); // 최단 경로로 래핑
        g.rotation.y += diff * (1 - Math.exp(-10 * dt));
      }
      // 충전 표시 토글
      const fx = fxRefs.current[idx];
      if (fx) fx.visible = car.status === 'charging';
      // 주행 중 살짝 바운스 (충전 중엔 정지)
      const childCar = g.children[0];
      if (childCar) {
        childCar.position.y =
          car.status === 'charging' ? 0 : Math.sin(state.clock.elapsedTime * 6 + idx) * 0.012;
      }
    });
    // 남는 슬롯 숨김
    slots.forEach((i) => {
      const g = groupRefs.current[i];
      if (g) g.visible = i < cars.length;
    });
  });

  return (
    <group>
      {slots.map((i) => {
        const color = palette[i % palette.length];
        return (
          <group key={i} ref={(el) => (groupRefs.current[i] = el)}>
            <CuteCar color={color} />
            <group ref={(el) => (fxRefs.current[i] = el)} visible={false}>
              <ChargeFx />
            </group>
          </group>
        );
      })}
    </group>
  );
}

// ─────────── 지면 ───────────
function Ground({ danger }) {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[SPAN * 2 + 3, SPAN * 2 + 3]} />
        <meshStandardMaterial color={danger ? '#9fb98a' : '#bfe39a'} roughness={1} />
      </mesh>
      {/* 가장자리 테두리(보도) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
        <ringGeometry args={[SPAN * 1.45, SPAN * 1.55, 4]} />
        <meshStandardMaterial color="#a7cf86" />
      </mesh>
    </group>
  );
}

function Scene({ carsRef, stations, danger }) {
  const dirRef = useRef();
  return (
    <>
      <color attach="background" args={[danger ? '#f3c9c2' : '#cdeefb']} />
      <fog attach="fog" args={[danger ? '#f3c9c2' : '#cdeefb', 26, 52]} />

      <hemisphereLight args={['#ffffff', '#9bc97e', 0.95]} />
      <directionalLight
        ref={dirRef}
        position={[10, 16, 8]}
        intensity={1.15}
        color={danger ? '#ffd2c2' : '#fff4d6'}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-20}
        shadow-camera-right={20}
        shadow-camera-top={20}
        shadow-camera-bottom={-20}
        shadow-bias={-0.0004}
      />

      <Ground danger={danger} />
      <Roads />
      <District />
      <LakePark />
      <Suspense fallback={null}>
        <Vegetation />
      </Suspense>

      {stations.map((s) => (
        <ChargingStation key={s.id} position={[pctToWorld(s.x), 0, pctToWorld(s.y)]} />
      ))}

      <CarFleet carsRef={carsRef} />

      <OrbitControls
        enablePan={false}
        enableZoom
        enableDamping
        dampingFactor={0.08}
        minDistance={18}
        maxDistance={42}
        minPolarAngle={Math.PI / 6}
        maxPolarAngle={Math.PI / 2.6}
        target={[0, 0.5, 0]}
      />
    </>
  );
}

function City3D({ carsRef, stations, danger }) {
  return (
    <div className="relative h-[420px] w-full overflow-hidden rounded-3xl border border-white/10 bg-[#cdeefb]">
      <Canvas
        shadows
        frameloop="always"
        dpr={[1, 1.6]}
        camera={{ position: [22, 20, 24], fov: 32 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <Suspense fallback={null}>
          <Scene carsRef={carsRef} stations={stations} danger={danger} />
        </Suspense>
      </Canvas>

      {/* 오버레이 범례 */}
      <div className="pointer-events-none absolute left-4 top-4 flex gap-2 text-[11px] font-mono">
        <span className="rounded-full border border-sky-200 bg-white/80 px-3 py-1 text-sky-700 shadow-sm backdrop-blur">⚡ 충전중</span>
        <span className="rounded-full border border-amber-200 bg-white/80 px-3 py-1 text-amber-700 shadow-sm backdrop-blur">🚗 주행중</span>
      </div>
      <div className="pointer-events-none absolute bottom-3 right-4 text-[10px] font-mono text-slate-500">
        드래그로 회전 · 휠로 확대
      </div>
    </div>
  );
}

export default memo(City3D);
