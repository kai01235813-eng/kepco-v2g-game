import {
  AlertTriangle,
  BatteryCharging,
  BookOpen,
  Braces,
  CircuitBoard,
  Compass,
  PlugZap,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Zap
} from 'lucide-react';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import City3D from './City3D.jsx';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis
} from 'recharts';

const MAX_DAYS = 30;
const TARGET_FUNDS = 15000;

const baseHistory = Array.from({ length: 6 }).map((_, idx) => ({
  day: idx,
  demand: 4000 + idx * 150,
  supply: 4300 + idx * 130,
  stability: 95 - idx * 2
}));

const formatNumber = (value) => new Intl.NumberFormat('ko-KR').format(value);

const statusColor = (value) => {
  if (value < 30) return 'text-rose-400';
  if (value < 60) return 'text-amber-500';
  return 'text-sky-500';
};

const pulseColor = (value) => {
  if (value < 30) return 'bg-rose-500/60';
  if (value < 60) return 'bg-amber-400/50';
  return 'bg-sky-300';
};

const describeGrid = (supplyGap, stability) => {
  if (stability <= 0) {
    return {
      label: 'BLACKOUT',
      message: '계통이 붕괴되었습니다. DR·인프라 전략을 재설계해야 합니다.'
    };
  }
  if (supplyGap < -800) {
    return {
      label: 'CRITICAL DEFICIT',
      message: '공급 부족이 심각합니다. 즉시 DR 발령 및 추가 발전자원 확보가 필요합니다.'
    };
  }
  if (supplyGap < 0) {
    return {
      label: 'DEFICIT',
      message: '공급이 다소 부족합니다. 선택적 DR 또는 부분적인 부하 조정이 요구됩니다.'
    };
  }
  if (supplyGap < 500) {
    return {
      label: 'TIGHT',
      message: '예비율이 낮습니다. 예비력 모니터링과 사전 DR 준비가 필요합니다.'
    };
  }
  if (supplyGap > 1500 && stability > 70) {
    return {
      label: 'SURPLUS',
      message: '여유 전력이 충분합니다. 스마트 충전으로 EV 자원을 저장해 두는 것이 유리합니다.'
    };
  }
  return {
    label: 'STABLE',
    message: '계통이 안정적입니다. 시장 가격과 DR 필요도를 보면서 점진적 인프라 투자를 검토할 수 있습니다.'
  };
};

// 도시 레이아웃: 격자형 차도 + EV 충전소 위치 (현실감 있는 불규칙 간격)
const H_LANES = [22, 38, 57, 78]; // 수평 차도 Y 좌표(%)
const V_LANES = [16, 37, 61, 83]; // 수직 차도 X 좌표(%)

const ALL_STATIONS = [
  { id: 'N1', x: V_LANES[0], y: H_LANES[0] },
  { id: 'N2', x: V_LANES[2], y: H_LANES[0] },
  { id: 'N3', x: V_LANES[0], y: H_LANES[2] },
  { id: 'N4', x: V_LANES[2], y: H_LANES[2] },
  { id: 'N5', x: V_LANES[1], y: H_LANES[1] },
  { id: 'N6', x: V_LANES[3], y: H_LANES[1] },
  { id: 'N7', x: V_LANES[1], y: H_LANES[3] },
  { id: 'N8', x: V_LANES[3], y: H_LANES[3] }
];

const spawnCar = (idx) => {
  const horizontal = idx % 2 === 0;
  if (horizontal) {
    const laneY = H_LANES[idx % H_LANES.length];
    return {
      id: `EV-${idx + 1}`,
      lane: 'h',
      dir: Math.random() > 0.5 ? 1 : -1,
      speed: 1.5 + Math.random() * 0.8,
      x: 8 + Math.random() * 84,
      y: laneY,
      status: 'driving',
      target: ALL_STATIONS[idx % ALL_STATIONS.length]
    };
  }
  const laneX = V_LANES[idx % V_LANES.length];
  return {
    id: `EV-${idx + 1}`,
    lane: 'v',
    dir: Math.random() > 0.5 ? 1 : -1,
    speed: 1.5 + Math.random() * 0.8,
    x: laneX,
    y: 12 + Math.random() * 76,
    status: 'driving',
    target: ALL_STATIONS[idx % ALL_STATIONS.length]
  };
};

const createInitialCars = () => Array.from({ length: 14 }, (_, idx) => spawnCar(idx));

const TOTAL_SECONDS = 300;

function App() {
  const [day, setDay] = useState(1);
  const [funds, setFunds] = useState(10000);
  const [stability, setStability] = useState(92);
  const [evCapacity, setEvCapacity] = useState(5200);
  const [maxEvCapacity, setMaxEvCapacity] = useState(10000);
  const [demand, setDemand] = useState(4600);
  const [generation, setGeneration] = useState(5000);
  const [history, setHistory] = useState(baseHistory);
  const [log, setLog] = useState({
    type: 'info',
    text: '2035년 K-V2G GRID MANAGER 프로토콜이 온라인 상태입니다.'
  });
  const [isGameOver, setIsGameOver] = useState(false);
  const [showManual, setShowManual] = useState(true);
  const [evFleet, setEvFleet] = useState({ charging: 58, transit: 42 });
  const [mode, setMode] = useState('auto'); // 'auto' | 'manual'
  // 차량 위치는 재렌더를 유발하지 않도록 ref 로 관리 (3D 씬이 useFrame 으로 읽음)
  const carsRef = useRef(createInitialCars());
  const [stations, setStations] = useState(ALL_STATIONS.slice(0, 4));
  const [elapsed, setElapsed] = useState(0);
  const [lastAiAction, setLastAiAction] = useState(null); // 'dr' | 'charge' | 'invest' | null

  const evRatio = Math.min(100, Math.round((evCapacity / maxEvCapacity) * 100));
  const supplyGap = generation + evCapacity * 0.4 - demand;
  const gridAdvice = describeGrid(supplyGap, stability);

  const chartGradient = useMemo(
    () => (stability < 35 ? '#f43f5e' : '#22d3ee'),
    [stability]
  );

  const pushHistory = (entry) => setHistory((prev) => [...prev.slice(-9), entry]);
  const pushLog = (text, type = 'info') => setLog({ text, type });

  const updateFleet = (deltaCharging = 0, deltaTransit = 0) => {
    setEvFleet((prev) => {
      let nextCharging = prev.charging + deltaCharging;
      let nextTransit = prev.transit + deltaTransit;
      nextCharging = Math.min(100, Math.max(0, nextCharging));
      nextTransit = Math.min(100, Math.max(0, nextTransit));
      const total = nextCharging + nextTransit || 1;
      const normalize = 100 / total;
      return {
        charging: Math.round(nextCharging * normalize),
        transit: Math.round(nextTransit * normalize)
      };
    });
  };

  const evaluateGrid = (currentStability) => {
    if (currentStability <= 0) {
      setIsGameOver(true);
      pushLog('BLACKOUT DETECTED :: 안정성 0%. 시뮬레이션 종료.', 'error');
      return true;
    }
    if (day >= MAX_DAYS) {
      setIsGameOver(true);
      pushLog('MISSION WINDOW CLOSED :: 30일 시뮬레이션 종료.', 'success');
      return true;
    }
    return false;
  };

  const resolveDay = () => {
    if (isGameOver) return;

    const nextDay = day + 1;
    const volatility = Math.random();
    let demandDelta = Math.floor(Math.random() * 900) - 200;
    let message = '수요/공급 곡선이 안정 범위에 머무릅니다.';
    let type = 'info';

    if (volatility > 0.82) {
      demandDelta += 1600;
      message = '⚠ 극한 기상: 냉난방 부하 급증';
      type = 'warning';
    } else if (volatility < 0.18) {
      demandDelta -= 900;
      message = '산업 휴지기: 대규모 부하 감쇄';
      type = 'success';
    }

    const baseDemand = 4400 + nextDay * 120;
    const nextDemand = Math.max(2800, baseDemand + demandDelta);
    const latentSupply = generation + evCapacity * 0.4;
    const margin = latentSupply - nextDemand;
    const stabilityDelta = margin < -800 ? -20 : margin < 200 ? -7 : 4;
    const nextStability = Math.max(0, Math.min(100, stability + stabilityDelta));

    const fleetVariance = Math.random() * 6 - 3;
    updateFleet(fleetVariance, -fleetVariance);

    setDay(nextDay);
    setDemand(nextDemand);
    setStability(nextStability);

    pushHistory({
      day: nextDay,
      demand: nextDemand,
      supply: latentSupply,
      stability: nextStability
    });
    pushLog(`DAY ${nextDay} :: ${message}`, type);

    evaluateGrid(nextStability);
  };

  const handleDischarge = () => {
    if (isGameOver || evCapacity < 800) {
      pushLog('가용 EV 용량 부족. Peak Cut 불가.', 'error');
      return;
    }
    const discharge = 1600;
    const revenue = 850;
    const incentive = 320;
    setEvCapacity((prev) => Math.max(0, prev - discharge));
    setFunds((prev) => prev + revenue - incentive);
    setStability((prev) => Math.min(100, prev + 15));
    setGeneration((prev) => prev + 150);
    updateFleet(-8, 8);
    pushLog(
      'DR 발령 :: EV 누출로 예비율 확보. 순이익 +' + formatNumber(revenue - incentive) + '억',
      'success'
    );
  };

  const handleCharge = () => {
    if (isGameOver || evCapacity >= maxEvCapacity) {
      pushLog('충전 큐 포화. Smart Charging 중단.', 'warning');
      return;
    }
    const charge = 2300;
    const cost = 260;
    setEvCapacity((prev) => Math.min(maxEvCapacity, prev + charge));
    setFunds((prev) => prev - cost);
    setStability((prev) => Math.max(0, prev - 4));
    updateFleet(10, -10);
    pushLog('스마트 충전 :: 야간 잉여 전력 흡수, 비용 -' + formatNumber(cost) + '억', 'info');
  };

  const handleInvest = () => {
    const price = 2200;
    if (isGameOver || funds < price) {
      pushLog('예산 경보 :: 인프라 CAPEX 부족', 'error');
      return;
    }
    setFunds((prev) => prev - price);
    setMaxEvCapacity((prev) => prev + 4500);
    setStability((prev) => Math.min(100, prev + 6));
    updateFleet(2, -2);
    setStations((prev) =>
      prev.length < ALL_STATIONS.length ? ALL_STATIONS.slice(0, prev.length + 1) : prev
    );
    pushLog('Infra Invest :: V2G 허브 확장, 최대 용량 +' + formatNumber(4500) + 'MWh', 'success');
  };

  const resetGame = () => {
    setDay(1);
    setFunds(10000);
    setStability(92);
    setEvCapacity(5200);
    setMaxEvCapacity(10000);
    setDemand(4600);
    setGeneration(5000);
    setHistory(baseHistory);
    setLog({
      type: 'info',
      text: '시스템 리부트 완료. 다시 지휘권을 확보했습니다.'
    });
    setEvFleet({ charging: 58, transit: 42 });
    setShowManual(true);
    setMode('auto');
    carsRef.current = createInitialCars();
    setElapsed(0);
    setLastAiAction(null);
    setIsGameOver(false);
  };

  const statusChips = [
    {
      label: 'GRID STABILITY',
      value: `${Math.round(stability)} %`,
      icon: ShieldCheck,
      accent: 'text-sky-500'
    },
    {
      label: 'TOTAL BUDGET',
      value: `₩ ${formatNumber(funds)} 억`,
      icon: CircuitBoard,
      accent: 'text-emerald-600'
    },
    {
      label: 'EV CAPACITY',
      value: `${formatNumber(evCapacity)} / ${formatNumber(maxEvCapacity)} MWh`,
      icon: BatteryCharging,
      accent: 'text-blue-300'
    }
  ];

  // EV 플릿이 자연스럽게 요동치는 효과 (실시간 네비게이션 느낌)
  useEffect(() => {
    if (isGameOver) return;
    const id = setInterval(() => {
      carsRef.current = carsRef.current.map((car) => {
          if (car.status === 'driving') {
            // 차도에 따른 일관된 방향 이동
            if (car.lane === 'h') {
              let nextX = car.x + car.dir * car.speed;
              if (nextX > 90 || nextX < 10) {
                const dir = -car.dir;
                nextX = Math.min(90, Math.max(10, car.x + dir * car.speed));
                return { ...car, dir, x: nextX };
              }
              // 일정 확률로 충전소 진입 시도
              if (stations.length && Math.random() < 0.08) {
                const target = stations[Math.floor(Math.random() * stations.length)];
                return { ...car, status: 'approaching', target };
              }
              return { ...car, x: nextX };
            }
            // 수직 차선 이동
            let nextY = car.y + car.dir * car.speed;
            if (nextY > 85 || nextY < 15) {
              const dir = -car.dir;
              nextY = Math.min(85, Math.max(15, car.y + dir * car.speed));
              return { ...car, dir, y: nextY };
            }
            if (stations.length && Math.random() < 0.08) {
              const target = stations[Math.floor(Math.random() * stations.length)];
              return { ...car, status: 'approaching', target };
            }
            return { ...car, y: nextY };
          }
          if (car.status === 'approaching') {
            // 차선 방향을 유지하며 충전소로 접근
            const target = car.target ?? stations[0] ?? ALL_STATIONS[0];
            if (car.lane === 'h') {
              const laneY = H_LANES.reduce((p, c) =>
                Math.abs(c - car.y) < Math.abs(p - car.y) ? c : p
              , H_LANES[0]);
              const targetX = target.x;
              const dir = targetX >= car.x ? 1 : -1;
              const nextX = car.x + dir * car.speed;
              if (Math.abs(targetX - nextX) <= car.speed) {
                return { ...car, x: targetX, y: laneY, status: 'charging' };
              }
              return { ...car, x: nextX, y: laneY, dir };
            }
            const laneX = V_LANES.reduce((p, c) =>
              Math.abs(c - car.x) < Math.abs(p - car.x) ? c : p
            , V_LANES[0]);
            const targetY = target.y;
            const dir = targetY >= car.y ? 1 : -1;
            const nextY = car.y + dir * car.speed;
            if (Math.abs(targetY - nextY) <= car.speed) {
              return { ...car, x: laneX, y: targetY, status: 'charging' };
            }
            return { ...car, x: laneX, y: nextY, dir };
          }
          // charging 상태: 패드 위에 거의 고정, 가끔만 출발
          if (car.status === 'charging') {
            const targetX = car.target?.x ?? car.x;
            const targetY = car.target?.y ?? car.y;
            const snapX = car.x + (targetX - car.x) * 0.8;
            const snapY = car.y + (targetY - car.y) * 0.8;
            // 낮은 확률로 차도를 따라 다시 출발
            if (Math.random() < 0.03) {
              const horizontal = Math.random() > 0.5;
              if (horizontal) {
                const laneY = H_LANES.reduce((p, c) =>
                  Math.abs(c - snapY) < Math.abs(p - snapY) ? c : p
                , H_LANES[0]);
                return {
                  ...car,
                  lane: 'h',
                  status: 'driving',
                  dir: Math.random() > 0.5 ? 1 : -1,
                  x: snapX,
                  y: laneY,
                  target: stations[Math.floor(Math.random() * stations.length)] ?? car.target
                };
              }
              const laneX = V_LANES.reduce((p, c) =>
                Math.abs(c - snapX) < Math.abs(p - snapX) ? c : p
              , V_LANES[0]);
              return {
                ...car,
                lane: 'v',
                status: 'driving',
                dir: Math.random() > 0.5 ? 1 : -1,
                x: laneX,
                y: snapY,
                target: stations[Math.floor(Math.random() * stations.length)] ?? car.target
              };
            }
            return { ...car, x: snapX, y: snapY };
          }
          return car;
      });
    }, 320);
    return () => clearInterval(id);
  }, [isGameOver, stations]);

  // 전체 시뮬레이션 타이머 (Operation Window)
  useEffect(() => {
    if (isGameOver || showManual) return;
    const id = setInterval(() => {
      const drift = Math.random() * 4 - 2;
      updateFleet(drift, -drift);
      setElapsed((e) => {
        const next = Math.min(TOTAL_SECONDS, e + 1);
        if (next >= TOTAL_SECONDS && !isGameOver) {
          setIsGameOver(true);
          pushLog('OPERATION WINDOW TIMEOUT :: 시뮬레이션 시간이 종료되었습니다.', 'warning');
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [isGameOver, showManual]);

  // AUTO PILOT 모드: AI가 주기적으로 조작 + Day 진행
  useEffect(() => {
    if (mode !== 'auto' || showManual || isGameOver) return;
    const id = setInterval(() => {
      // 간단한 정책 기반 제어
      if (stability < 35 && evCapacity >= 800) {
        handleDischarge();
        setLastAiAction('dr');
      } else if (stability > 60 && evCapacity < maxEvCapacity * 0.6) {
        handleCharge();
        setLastAiAction('charge');
      }
      if (day < 10 && funds > 3000 && Math.random() < 0.25) {
        handleInvest();
        setLastAiAction('invest');
      }
      resolveDay();
    }, 2600);
    return () => clearInterval(id);
  }, [mode, showManual, isGameOver, stability, evCapacity, maxEvCapacity, day, funds]);

  return (
    <div className="relative min-h-screen overflow-hidden bg-gradient-to-b from-[#eaf6ff] via-[#f1f8ef] to-[#fff5ec]">
      <div className="grid-overlay pointer-events-none absolute inset-0 opacity-50" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_18%_18%,rgba(125,211,252,0.22),transparent_60%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_2%,rgba(253,224,196,0.35),transparent_55%)]" />

      <div className="relative z-10 mx-auto max-w-7xl px-4 pb-12 pt-6">
        <header className="glass-panel mb-6 flex flex-col gap-4 rounded-2xl border-sky-200 bg-white/70 p-6 shadow-neon md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <div className="neon-ring rounded-2xl bg-sky-100 p-4">
              <Zap className="h-8 w-8 text-sky-500" />
            </div>
            <div>
              <p className="font-orbitron text-xs tracking-[0.4em] text-sky-600/70">
                KEPCO V2G GRID SYSTEM
              </p>
              <h1 className="font-orbitron text-3xl tracking-wide text-slate-800">
                KEPCO V2G GRID SYSTEM
              </h1>
              <p className="text-sm text-slate-500">KEPCO 내부 교육용 V2G 계통 시뮬레이터</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <div className="glass-panel w-72 rounded-xl border border-slate-200 bg-sky-50/80 px-4 py-3">
              <div className="flex items-center justify-between text-[10px] font-mono text-slate-600">
                <span className="flex items-center gap-1">
                  <Sparkles className="h-3 w-3 text-sky-500 animate-pulse" />
                  OPERATION WINDOW
                </span>
                <span>{Math.max(0, TOTAL_SECONDS - elapsed)}s</span>
              </div>
              <div className="mt-2 h-3 w-full rounded-full bg-slate-200 overflow-hidden relative">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 via-blue-400 to-fuchsia-400 transition-all"
                  style={{ width: `${(elapsed / TOTAL_SECONDS) * 100}%` }}
                />
                <div
                  className="absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.8)] transition-all"
                  style={{ left: `calc(${(elapsed / TOTAL_SECONDS) * 100}% - 6px)` }}
                />
              </div>
              <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                <span>DAY {day} / {MAX_DAYS}</span>
                <span className="text-sky-500">Ready • Aim • Control</span>
              </div>
            </div>
          </div>
        </header>

        <main className="grid gap-6 lg:grid-cols-12">
          <section className="glass-panel space-y-4 rounded-2xl border-slate-200 bg-white/70 p-5 lg:col-span-3">
            {statusChips.map(({ label, value, icon: Icon, accent }) => (
              <div key={label} className="rounded-xl border border-slate-200 bg-sky-50/80 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs tracking-[0.4em] text-slate-500">{label}</p>
                  <Icon className="h-4 w-4 text-sky-500" />
                </div>
                <p className={`${accent} mt-2 font-orbitron text-lg`}>{value}</p>
              </div>
            ))}

            <div className="rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50 to-emerald-50 p-5 shadow-neon">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>V2G BUFFER</span>
                <span>{evRatio}%</span>
              </div>
              <div className="relative mt-4 h-24 overflow-hidden rounded-2xl border border-slate-200 bg-white/70 p-3">
                <div className="absolute inset-1 rounded-2xl border border-sky-100" />
                <div className="space-y-2">
                  <div className="flex justify-between text-[11px] text-slate-600 font-mono">
                    <span>충전량</span>
                    <span>{Math.round((evCapacity / maxEvCapacity) * 100)}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-400 to-blue-500"
                      style={{ width: `${(evCapacity / maxEvCapacity) * 100}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-600 font-mono mt-1">
                    <span>공급 여력</span>
                    <span>{Math.round(Math.min(1, (evCapacity * 0.4) / (demand || 1)) * 100)}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-lime-400"
                      style={{
                        width: `${Math.min(1, (evCapacity * 0.4) / (demand || 1)) * 100}%`
                      }}
                    />
                  </div>
                </div>
              </div>
              <div className="mt-3 text-[11px] text-slate-500">
                충전량과 공급 여력의 균형을 보며 DR·충전 전략을 조정하세요.
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white/85 p-4">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Compass className="h-4 w-4" />
                CONTROL TIPS
              </div>
              <ul className="mt-3 space-y-2 text-xs text-slate-600">
                <li>• 안정성 30% 이하 시 즉시 DR을 발령해 블랙아웃을 차단하세요.</li>
                <li>• Smart Charging은 안정성 70% 이상 구간에서 사용하면 효율적입니다.</li>
                <li>• Infra Invest는 Day 10 이전 1회 이상 실행해 예비 용량을 확보하세요.</li>
              </ul>
            </div>
          </section>

          <section className="glass-panel relative flex flex-col rounded-3xl border-slate-200 bg-white/80 p-6 lg:col-span-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="text-xs tracking-[0.4em] text-slate-500">REAL-TIME CITY</p>
                <h2 className="font-orbitron text-xl text-slate-800">EV Flow Playground</h2>
              </div>
              <div className="flex gap-2 text-[11px] font-mono text-slate-500">
                <span className="rounded-full bg-sky-100 px-3 py-1 text-sky-600">Charging</span>
                <span className="rounded-full bg-amber-500/10 px-3 py-1 text-amber-600">Driving</span>
              </div>
            </div>
            <Suspense
              fallback={
                <div className="flex h-[420px] w-full items-center justify-center rounded-3xl border border-slate-200 bg-sky-50 text-sm text-sky-600">
                  3D 도시 로딩 중…
                </div>
              }
            >
              <City3D carsRef={carsRef} stations={stations} danger={stability < 30} />
            </Suspense>
            <div className="mt-4 rounded-2xl border border-slate-100 bg-sky-50/80 p-4 font-mono text-sm">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Braces className="h-4 w-4" />
                SYSTEM LOG // KEPCO-V2G-NET
                <span className={`ml-auto h-2 w-2 rounded-full ${pulseColor(stability)} animate-pulse`} />
              </div>
              <p
                className={`mt-2 ${
                  log.type === 'error'
                    ? 'text-rose-500'
                    : log.type === 'warning'
                      ? 'text-amber-600'
                      : log.type === 'success'
                        ? 'text-emerald-600'
                        : 'text-sky-700'
                }`}
              >
                [{new Date().toLocaleTimeString()}] {log.text}
              </p>
            </div>
          </section>

          <section className="glass-panel flex flex-col gap-4 rounded-2xl border-slate-200 bg-white/70 p-5 lg:col-span-3">
            <p className="text-xs tracking-[0.4em] text-slate-500 flex items-center gap-2">
              COMMAND PROTOCOLS
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              계통 상황에 맞춰 DR, 스마트 충전, 인프라 투자를 조합하는 제어 대시보드입니다.
            </p>
            <div className="space-y-4">
              <ActionButton
                title="Peak Cut / DR"
                subtitle="EV 방전을 통한 피크 차단"
                accent="from-rose-100 to-rose-50"
                chip="+수익"
                chipColor="text-rose-500 border-rose-400/50"
                icon={TrendingUp}
                highlight={mode === 'auto' && lastAiAction === 'dr'}
                onClick={handleDischarge}
                disabled={isGameOver || showManual || mode === 'auto' || evCapacity < 800}
              />
              <ActionButton
                title="Smart Charging"
                subtitle="잉여 전력 흡수 및 예비율 확보"
                accent="from-sky-100 to-sky-50"
                chip="-비용"
                chipColor="text-sky-600 border-sky-400/50"
                icon={PlugZap}
                highlight={mode === 'auto' && lastAiAction === 'charge'}
                onClick={handleCharge}
                disabled={isGameOver || showManual || mode === 'auto' || evCapacity >= maxEvCapacity}
              />
              <ActionButton
                title="Infra Invest"
                subtitle="양방향 충전 허브 확장"
                accent="from-emerald-100 to-emerald-50"
                chip="-2200억"
                chipColor="text-emerald-600 border-emerald-400/50"
                icon={CircuitBoard}
                highlight={mode === 'auto' && lastAiAction === 'invest'}
                onClick={handleInvest}
                disabled={isGameOver || showManual || mode === 'auto' || funds < 2200}
              />
            </div>
            <MiniChart
              history={history}
              chartGradient={chartGradient}
              advice={gridAdvice}
              mode={mode}
              lastAiAction={lastAiAction}
            />

            <button
              type="button"
              onClick={() => setMode((m) => (m === 'auto' ? 'manual' : 'auto'))}
              disabled={isGameOver || showManual}
              className={`w-full rounded-2xl px-6 py-4 font-orbitron text-sm tracking-[0.3em] transition ${
                isGameOver
                  ? 'cursor-not-allowed bg-slate-300 text-slate-500'
                  : mode === 'auto'
                    ? 'bg-gradient-to-r from-sky-400 to-blue-400 text-slate-800 shadow-neon hover:opacity-90'
                    : 'bg-white text-sky-600 border border-sky-300 hover:bg-sky-50'
              }`}
            >
              {isGameOver
                ? 'SIMULATION LOCK'
                : mode === 'auto'
                  ? 'AUTO MODE // AI CONTROL'
                  : 'MANUAL MODE // USER CONTROL'}
            </button>
          </section>
        </main>
      </div>

      {isGameOver && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-900/40 backdrop-blur-md px-4">
          <div className="glass-panel relative w-full max-w-xl rounded-3xl border border-slate-200 bg-white/85 p-8 text-center">
            <div className="absolute inset-x-8 top-0 h-1 rounded-full bg-gradient-to-r from-rose-500 via-cyan-400 to-emerald-400" />
            {stability <= 0 ? (
              <AlertTriangle className="mx-auto mb-4 h-16 w-16 text-rose-400" />
            ) : (
              <ShieldCheck className="mx-auto mb-4 h-16 w-16 text-emerald-600" />
            )}
            <h3 className="font-orbitron text-2xl text-slate-800">SIMULATION REPORT</h3>
            <p className="mt-3 text-slate-600">
              {stability <= 0
                ? '전력망 붕괴 발생. 안정성 재설계가 필요합니다.'
                : funds >= TARGET_FUNDS
                  ? 'KEPCO 지침 달성. 수익 목표 및 안정성 기준 모두 충족했습니다.'
                  : '안정성 유지에 성공했으나 목표 수익을 달성하지 못했습니다.'}
            </p>

            <div className="mt-6 grid grid-cols-2 gap-4 text-left text-sm">
              <div className="rounded-2xl border border-slate-200 bg-white/80 p-4">
                <p className="text-xs text-slate-500">FINAL BUDGET</p>
                <p className="font-orbitron text-xl text-emerald-600">
                  ₩ {formatNumber(funds)} 억
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white/80 p-4">
                <p className="text-xs text-slate-500">GRID STABILITY</p>
                <p className="font-orbitron text-xl text-sky-500">{Math.round(stability)} %</p>
              </div>
            </div>

            <button
              onClick={resetGame}
              className="mt-6 w-full rounded-2xl bg-white/90 px-6 py-3 font-orbitron text-slate-900 transition hover:bg-white"
            >
              RESTART SIMULATION
            </button>
          </div>
        </div>
      )}

      {showManual && <ManualOverlay onClose={() => setShowManual(false)} />}
    </div>
  );
}

function CitySim({ cars, stations, stability }) {
  return (
    <div className="relative h-[420px] w-full overflow-hidden rounded-3xl border border-slate-200 bg-[#050c19]">
      <div className="absolute inset-6 rounded-3xl border border-slate-100 bg-gradient-to-br from-slate-900/60 to-black/40">
        {/* 도시 오브젝트 */}
        <div className="absolute inset-2 pointer-events-none">
          {/* 상점가 */}
          <div className="absolute left-[10%] top-[12%] h-16 w-32 rounded-xl bg-white/85 border border-slate-300 shadow-lg shadow-amber-400/10">
            <div className="h-4 w-full rounded-t-xl bg-amber-400/80" />
            <p className="mt-1 text-[10px] text-center text-amber-100">상점가</p>
          </div>
          {/* 아파트단지 */}
          <div className="absolute right-[8%] top-[18%] h-24 w-36 rounded-2xl bg-white/90 border border-slate-300 grid grid-cols-4 gap-1 p-2">
            {Array.from({ length: 16 }).map((_, i) => (
              <div
                key={i}
                className="h-3 w-4 rounded-sm bg-sky-300 shadow-[0_0_6px_rgba(34,211,238,0.6)]"
              />
            ))}
            <p className="absolute -bottom-4 left-1/2 -translate-x-1/2 text-[10px] text-slate-600">
              아파트단지
            </p>
          </div>
          {/* 학교 */}
          <div className="absolute left-[12%] bottom-[18%] h-18 w-36 rounded-2xl bg-white/80 border border-slate-300">
            <div className="m-2 h-10 rounded-xl border-2 border-slate-300 border-dashed" />
            <p className="text-[10px] text-center text-slate-600">학교</p>
          </div>
          {/* 호수 공원 */}
          <div className="absolute right-[10%] bottom-[12%] h-20 w-40 rounded-2xl bg-sky-200 border border-sky-300 overflow-hidden">
            <div className="absolute inset-3 rounded-2xl bg-emerald-700/60" />
            <div className="absolute inset-4 rounded-2xl bg-gradient-to-br from-cyan-500/40 to-emerald-500/30 mix-blend-screen" />
            <p className="absolute bottom-1 left-1/2 -translate-x-1/2 text-[10px] text-emerald-50">
              호수공원
            </p>
          </div>
        </div>

        {/* 차도 (수직/수평 격자) */}
        {V_LANES.map((x) => (
          <div
            key={`v-${x}`}
            className="absolute top-0 h-full w-2 bg-slate-200"
            style={{ left: `${x}%` }}
          />
        ))}
        {H_LANES.map((y) => (
          <div
            key={`h-${y}`}
            className="absolute left-0 h-2 w-full bg-slate-200"
            style={{ top: `${y}%` }}
          />
        ))}

        {stations.map((station) => (
          <div
            key={station.id}
            className="absolute flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-2xl border border-sky-300 bg-sky-100 backdrop-blur"
            style={{ left: `${station.x}%`, top: `${station.y}%` }}
          >
            <div className="h-2 w-6 rounded-full bg-sky-400" />
            <div className="mt-1 h-1 w-4 rounded-full bg-sky-300" />
            <p className="mt-1 text-[9px] font-mono text-sky-700">EV충전소</p>
          </div>
        ))}

        {cars.map((car) => (
          <div
            key={car.id}
            className="absolute -translate-x-1/2 -translate-y-1/2 transition-all duration-700 ease-[cubic-bezier(.4,.0,.2,1)]"
            style={{ left: `${car.x}%`, top: `${car.y}%` }}
          >
            <div
              className={`relative flex h-7 w-11 items-center justify-center rounded-full ${
                car.status === 'charging' ? 'bg-yellow-300/90' : 'bg-sky-300/90'
              } shadow-[0_0_18px_rgba(34,211,238,0.45)]`}
            >
              <div className="absolute -top-1 h-2 w-6 rounded-full bg-white/60" />
              <div className="absolute left-1 h-2 w-1 rounded bg-sky-50/70" />
              <div className="absolute right-1 h-2 w-1 rounded bg-sky-50/70" />
              <span className="text-[11px] font-bold text-slate-900">
                {car.status === 'charging' ? '⚡' : '🚗'}
              </span>
            </div>
            <p className="mt-0.5 text-center text-[9px] font-mono text-slate-600">{car.id}</p>
            <p className="text-center text-[9px] font-mono text-amber-100">
              {car.status === 'charging' ? '충전중' : '이동중'}
            </p>
          </div>
        ))}

        <div
          className={`pointer-events-none absolute inset-0 rounded-3xl transition duration-700 ${
            stability < 30 ? 'shadow-[0_0_45px_rgba(248,113,113,0.35)]' : 'shadow-[0_0_35px_rgba(34,197,94,0.2)]'
          }`}
        />
      </div>
    </div>
  );
}

function ManualOverlay({ onClose }) {
  const sections = [
    {
      title: 'V2G 기술 설명',
      body: '전기차 배터리를 양방향으로 활용하여 전력 피크를 낮추고 잉여 전력을 저장합니다. KEPCO는 분산 자원을 집합 제어해 예비율을 확보합니다.'
    },
    {
      title: 'V2G 운영방법',
      body: '차량을 제어 허브에 연결한 뒤 DR(방전), Smart Charging(충전), Infra Invest(용량확장)을 적시에 조합해 수요 신호를 관리합니다.'
    },
    {
      title: '한전의 역할',
      body: '실시간 수요 예측, DR 보상 정책, 인프라 투자로 EV 자산을 조정합니다. 안정성 0%가 되지 않도록 예비율을 모니터링해야 합니다.'
    },
    {
      title: '게임 플레이 방법',
      body: '시뮬레이션 시간 동안 AUTO 모드에서 AI 제어를 관찰한 뒤, MANUAL MODE로 전환해 DR·Smart Charging·Infra Invest를 직접 조합하며 계통을 안정화해 보세요.'
    }
  ];
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-900/40 backdrop-blur-2xl px-4">
      <div className="glass-panel relative w-full max-w-4xl rounded-3xl border border-slate-200 bg-white/85 p-8 text-slate-700">
        <div className="absolute inset-x-8 top-0 h-1 rounded-full bg-gradient-to-r from-cyan-500 via-blue-500 to-emerald-400" />
        <div className="mb-6 flex items-center gap-3">
          <BookOpen className="h-10 w-10 text-sky-500" />
          <div>
            <p className="font-orbitron text-xs tracking-[0.5em] text-slate-500">SIM BRIEFING</p>
            <h2 className="font-orbitron text-3xl text-slate-800">K-V2G GRID MANAGER MANUAL</h2>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {sections.map((section) => (
            <div key={section.title} className="rounded-2xl border border-slate-200 bg-white/70 p-4">
              <p className="flex items-center gap-2 text-xs text-sky-500">
                <Target className="h-4 w-4" />
                {section.title}
              </p>
              <p className="mt-2 text-sm text-slate-600">{section.body}</p>
            </div>
          ))}
        </div>
        <button
          onClick={onClose}
          className="mt-6 w-full rounded-2xl bg-gradient-to-r from-sky-400 to-blue-400 px-6 py-3 font-orbitron text-lg text-slate-800 hover:opacity-90"
        >
          ENTER SIMULATION
        </button>
      </div>
    </div>
  );
}

function MiniChart({ history, chartGradient, advice, mode, lastAiAction }) {
  const actionLabel =
    lastAiAction === 'dr'
      ? 'DR 발령 (Peak Cut)'
      : lastAiAction === 'charge'
        ? 'Smart Charging'
        : lastAiAction === 'invest'
          ? 'Infra Invest'
          : '대기 중';

  const actionColor =
    lastAiAction === 'dr'
      ? 'text-rose-500'
      : lastAiAction === 'charge'
        ? 'text-sky-600'
        : lastAiAction === 'invest'
          ? 'text-emerald-600'
          : 'text-slate-500';

  return (
    <div className="rounded-2xl border border-slate-200 bg-white/80 p-4">
      <div className="mb-1 flex items-center justify-between">
        <div className="text-xs tracking-[0.4em] text-slate-500">GRID SIGNAL</div>
        <div className="flex gap-2 text-[10px] font-mono">
          <span className="flex items-center gap-1 text-rose-500">
            <span className="h-2 w-2 rounded-full bg-rose-400" />
            수요
          </span>
          <span className="flex items-center gap-1 text-sky-500">
            <span className="h-2 w-2 rounded-full bg-sky-400" />
            공급
          </span>
        </div>
      </div>
      <div className="h-48">
        <ResponsiveContainer>
          <LineChart data={history} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
            <CartesianGrid strokeDasharray="4 4" stroke="#cbd5e1" strokeOpacity={0.5} vertical={false} />
            <XAxis
              dataKey="day"
              stroke="#475569"
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 10 }}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#ffffff',
                borderColor: '#e2e8f0',
                borderRadius: '10px'
              }}
            />
            <Line type="monotone" dataKey="demand" stroke="#f472b6" strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="supply" stroke={chartGradient} strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 text-[11px] text-slate-600">
        <span className="mr-1 font-mono text-xs text-sky-500">{advice.label}:</span>
        {mode === 'auto'
          ? `AI 모드: ${advice.message} (자동 조치 수행 중)`
          : `수동 모드: ${advice.message}`}
      </div>
      <div className={`mt-1 text-[11px] font-mono ${actionColor}`}>
        AI 조치: {actionLabel}
      </div>
    </div>
  );
}

function ActionButton({ title, subtitle, chip, chipColor, accent, icon: Icon, highlight, ...props }) {
  return (
    <button
      {...props}
      className={`group w-full rounded-2xl border bg-gradient-to-br ${accent} p-4 text-left transition hover:border-sky-300 hover:shadow-[0_0_35px_rgba(34,211,238,0.3)] disabled:cursor-not-allowed disabled:opacity-40 ${
        highlight ? 'ring-2 ring-cyan-400 shadow-[0_0_30px_rgba(34,211,238,0.6)]' : 'border-slate-200'
      }`}
    >
      <div className="mb-3 flex items-start justify-between">
        <div className="rounded-2xl bg-sky-100 p-3 shadow-inner ring-1 ring-white/10">
          <Icon className="h-6 w-6 text-slate-800" />
        </div>
        <span className={`rounded-full border px-3 py-1 text-xs ${chipColor}`}>{chip}</span>
      </div>
      <p className="font-orbitron text-lg text-slate-800">{title}</p>
      <p className="mt-1 text-sm text-slate-600">{subtitle}</p>
    </button>
  );
}

export default App;

