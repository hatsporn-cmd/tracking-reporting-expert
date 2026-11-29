import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, CheckCircle2 } from 'lucide-react';
import { INSPECTION_TASKS, taskStatusColor } from '../data/inspectionTasks.js';
import { loadThree } from './threeLoader.js';

const materialColors = { 'room-line': '#64748b', 'wall-plaster': '#cbd5e1', 'wall-skim': '#e2e8f0', 'floor-level': '#94a3b8', 'paint-primer': '#dbeafe', 'paint-finish': '#f8fafc', 'bath-tile': '#94a3b8', 'ceiling-frame': '#475569', 'ceiling-board': '#f1f5f9', 'entry-door': '#8b5e3c', 'bath-door': '#402f17', 'shower-screen': '#7dd3fc', 'wood-skirting': '#a16207', 'bath-fixtures': '#f8fafc', 'floor-check': '#f59e0b', 'wood-floor': '#b77946' };

export default function RoomModelViewer3D({ room, taskStates = {}, language = 'TH', compact = false, requestedTasks = null }) {
  const canvasHost = useRef(null); const modelRef = useRef(null);
  const languageRef = useRef(language);
  const [selectedPartState, setSelectedPartState] = useState({ room: null, partId: null }); const selectedPart = selectedPartState.room === room ? selectedPartState.partId : null; const setSelectedPart = React.useCallback(partId => setSelectedPartState({ room, partId }), [room]); const [mode, setMode] = useState('status'); const [workFilter, setWorkFilter] = useState('ALL'); const [viewerState, setViewerState] = useState('loading'); const [tooltip, setTooltip] = useState(null); const [controlsOpen, setControlsOpen] = useState(true); const [tasksOpen, setTasksOpen] = useState(true);
  useEffect(() => { languageRef.current = language; }, [language]);
  const requestedTaskKey = requestedTasks?.join('|') ?? '';
  const allowedTasks = React.useMemo(() => requestedTasks ? INSPECTION_TASKS.filter(task => requestedTasks.includes(task.th) || requestedTasks.includes(task.en) || requestedTasks.includes(task.partId)) : INSPECTION_TASKS, [requestedTasks]);
  const text = language === 'TH';
  useEffect(() => {
    let disposed = false; let frame = 0; let renderer; let controls; let scene; let camera; let resizeObserver;
    const cleanups = [];
    loadThree().then(({ THREE, OrbitControls }) => {
      if (disposed || !canvasHost.current) return;
      const host = canvasHost.current; scene = new THREE.Scene(); scene.background = new THREE.Color('#e7edf3');
      camera = new THREE.PerspectiveCamera(43, host.clientWidth / Math.max(host.clientHeight, 1), 0.1, 100);
      camera.position.set(9, 7.2, 9.5);
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false }); renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75)); renderer.setSize(host.clientWidth, host.clientHeight); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.domElement.style.touchAction = 'none'; host.appendChild(renderer.domElement);
      controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.target.set(0, 1, 0); controls.minDistance = 4.5; controls.maxDistance = 24; controls.screenSpacePanning = true;
      scene.add(new THREE.HemisphereLight(0xffffff, 0x9ca3af, 2.0)); const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(8, 14, 10); scene.add(key); const fill = new THREE.DirectionalLight(0x93c5fd, 1.25); fill.position.set(-8, 7, -9); scene.add(fill);
      const floor = new THREE.Mesh(new THREE.BoxGeometry(8, 0.18, 6.4), new THREE.MeshStandardMaterial({ color: 0xd8ccb8, roughness: 0.84 })); floor.position.y = -0.08; scene.add(floor);
      const groups = new Map(); const clickable = [];
      const definitions = {
        'room-line': [
    [0, 0, -3.18, 8.08, 0.035, 0.08],
    [0, 0, 3.18, 8.08, 0.035, 0.08],
    [-4, 0, 0, 0.08, 0.035, 6.48],
    [4, 0, 0, 0.08, 0.035, 6.48],
  ],
  'wall-plaster': [
    [-3.94, 1.35, 0, 0.12, 2.7, 6.36],
    [3.96, 1.37, -0.02, 0.11, 2.65, 6.39],
    [1.52, 1.35, -2.01, 0.12, 2.7, 2.08],
    [0, 1.35, -3.12, 7.8, 2.7, 0.12],
    [0.04, 1.35, 3.12, 7.8, 2.7, 0.12],
  ],
  'wall-skim': [
    [0, 1.35, 1.08, 0.12, 2.7, 3.99],
    [-0.06, 1.35, 3.07, 7.89, 2.7, 0.01],
    [-1.04, 1.35, -3.04, 5.21, 2.7, 0.01],
    [-1.91, 1.35, -0.9, 3.95, 2.7, 0.12],
    [2.7, 1.35, -0.9, 2.48, 2.7, 0.12],
    [0.09, 1.38, 1.08, 0.005, 2.7, 3.99],
    [-3.86, 1.38, 0, 0.005, 2.7, 6.11],
  ],
  'floor-level': [[0, 0.035, 0.06, 7.8, 0.035, 6.18]],
  'paint-primer': [
    [-3.86, 1.35, 0, 0.045, 2.7, 6.11],
    [0.07, 1.35, 1.07, 0.01, 2.7, 4.05],
  ],
  'paint-finish': [
    [0.09, 1.35, 1.1, 0.01, 2.7, 3.99],
    [-3.86, 1.35, -0.01, 0.045, 2.7, 6.11],
  ],
  'bath-tile': [[2.7, 0.06, -2.02, 2.5, 0.045, 2.05]],
  'ceiling-frame': [
    [0.06, 2.63, -2.5, 7.86, 0.08, 0.08],
    [-0.06, 2.63, -1.2, 7.86, 0.08, 0.08],
    [-0.06, 2.63, 0.1, 7.86, 0.08, 0.08],
    [-0.06, 2.63, 1.37, 7.86, 0.08, 0.08],
    [-0.06, 2.63, 2.5, 7.86, 0.08, 0.08],
  ],
  'ceiling-board': [[0.06, 2.55, 0, 7.75, 0.08, 6.05]],
  'entry-door': [
    [3.95, 1.14, -0.22, 0.16, 2.05, 1.05],
    [-0.02, 1.14, -0.22, 0.25, 2.05, 1.05],
    [3.95, 1.14, -0.58, 0.21, 0.18, 0.035],
    [3.95, 1.14, -0.53, 0.21, 0.045, 0.045],
  ],
  'bath-door': [
    [1.5, 1, -2.03, 0.21, 2, 0.85],
    [1.39, 0.98, -1.7, 0.035, 0.18, 0.035],
    [1.4, 0.98, -1.75, 0.05, 0.045, 0.06],
  ],
  'shower-screen': [
    [3.09, 1.06, -2.65, 0.025, 2.01, 0.82],
    [3.53, 1.01, -2.24, 0.9, 2.02, 0.055],
  ],
  'wood-skirting': [
    [0.04, 0.12, 3.04, 7.79, 0.16, 0.08],
    [-3.88, 0.12, 0, 0.08, 0.16, 6],
    [3.88, 0.12, 1.68, 0.08, 0.16, 2.77],
    [-1.18, 0.12, -3.04, 5.42, 0.16, 0.08],
    [2.66, 0.125, -0.8, 2.39, 0.135, 0.1],
  ],
  'bath-fixtures': [
    [3.48, 0.22, -1.55, 0.65, 0.6, 0.6],
    [3.48, 0.45, -1.5, 0.52, 0.08, 0.48],
    [3.49, 0.68, -1.1, 0.6, 0.22, 0.48],
    [2.82, 0.28, -1.42, 0.62, 0.48, 0.88],
    [2.82, 0.59, -1.42, 0.46, 0.18, 0.62],
    [2.82, 0.88, -1.2, 0.13, 0.5, 0.13],
    [3.62, 1.75, -3, 0.12, 0.08, 0.12],
  ],
  'floor-check': [
    [-1.19, 0.09, -1.96, 5.3, 0.025, 2.31],
    [0.05, 0.09, 1.16, 7.89, 0.025, 3.94],
  ],
  'wood-floor': [
    [-1.19, 0.1, -1.96, 5.38, 0.055, 2.3],
    [0.04, 0.1, 1.16, 7.89, 0.055, 3.94],
  ],

      };
      INSPECTION_TASKS.forEach(task => {
        const group = new THREE.Group(); group.userData.partId = task.partId; groups.set(task.partId, group); scene.add(group);
        for (const [x, y, z, width, height, depth] of definitions[task.partId] || []) {
          const glass = task.partId === 'shower-screen';
          const geometry = new THREE.BoxGeometry(width, height, depth);
          const ceiling = task.partId === 'ceiling-board';
          const material = new THREE.MeshStandardMaterial({ color: materialColors[task.partId], roughness: glass ? 0.18 : 0.62, metalness: glass ? 0.08 : 0.02, transparent: glass || ceiling || task.partId.includes('paint-'), depthWrite: !glass && !ceiling, opacity: glass ? 0.32 : ceiling ? 0.18 : task.partId.includes('paint-') ? 0.34 : 1, side: THREE.DoubleSide });
          const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z); mesh.userData.partId = task.partId; group.add(mesh); clickable.push(mesh);
          const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), new THREE.LineBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.35 })); edge.name = 'edgeLine'; mesh.add(edge);
        }
      });
      const raycaster = new THREE.Raycaster(); const pointer = new THREE.Vector2(); let downPoint;
      const rayHit = event => { const rect = renderer.domElement.getBoundingClientRect(); pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1; pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1; raycaster.setFromCamera(pointer, camera); return raycaster.intersectObjects(clickable, false)[0]; };
      const down = event => { downPoint = [event.clientX, event.clientY]; };
      const up = event => { if (!downPoint || Math.hypot(event.clientX - downPoint[0], event.clientY - downPoint[1]) > 5) return; const hit = rayHit(event); setSelectedPart(hit?.object.userData.partId || null); };
      const move = event => { const hit = rayHit(event); if (!hit) { setTooltip(null); return; } const rect = renderer.domElement.getBoundingClientRect(); const task = INSPECTION_TASKS.find(item => item.partId === hit.object.userData.partId); setTooltip({ x: event.clientX - rect.left, y: event.clientY - rect.top, label: languageRef.current === 'TH' ? task?.th : task?.en }); };
      renderer.domElement.addEventListener('pointerdown', down); renderer.domElement.addEventListener('pointerup', up); renderer.domElement.addEventListener('pointermove', move); cleanups.push(() => { renderer.domElement.removeEventListener('pointerdown', down); renderer.domElement.removeEventListener('pointerup', up); renderer.domElement.removeEventListener('pointermove', move); });
      const resize = () => { if (!host.clientWidth || !host.clientHeight) return; camera.aspect = host.clientWidth / host.clientHeight; camera.updateProjectionMatrix(); renderer.setSize(host.clientWidth, host.clientHeight); }; resizeObserver = new ResizeObserver(resize); resizeObserver.observe(host);
      modelRef.current = { camera, controls, scene, groups, renderer, defaultPosition: new THREE.Vector3(9, 7.2, 9.5), defaultTarget: new THREE.Vector3(0, 1, 0) }; setViewerState('ready');
      const animate = () => { if (disposed) return; frame = requestAnimationFrame(animate); controls.update(); renderer.render(scene, camera); }; animate();
    }).catch(() => { if (!disposed) setViewerState('fallback'); });
    return () => { disposed = true; cancelAnimationFrame(frame); resizeObserver?.disconnect(); cleanups.forEach(cleanup => cleanup()); controls?.dispose(); if (scene) scene.traverse(object => { if (object.geometry) object.geometry.dispose(); if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => material.dispose()); }); renderer?.dispose(); renderer?.domElement.remove(); modelRef.current = null; };
  }, [room, setSelectedPart, requestedTaskKey, allowedTasks]);

  useEffect(() => { const model = modelRef.current; if (!model) return; INSPECTION_TASKS.forEach(task => { const group = model.groups.get(task.partId); if (!group) return; group.visible = workFilter === 'ALL' || workFilter === task.partId; const color = taskStatusColor(taskStates[task.th] || taskStates[task.en] || ''); group.traverse(object => { if (!object.isMesh) return; if (mode === 'realistic') { object.material.color.set(materialColors[task.partId]); object.material.emissive.setHex(selectedPart === task.partId ? 0x1d4ed8 : 0x000000); object.material.emissiveIntensity = selectedPart === task.partId ? 0.26 : 0; } else { object.material.color.set(color); object.material.emissive.set(color); object.material.emissiveIntensity = selectedPart === task.partId ? 0.36 : 0.06; } }); }); model.scene.traverse(object => { if (object.name === 'edgeLine') object.visible = mode === 'status'; }); }, [taskStates, mode, selectedPart, workFilter, viewerState, requestedTaskKey, allowedTasks]);

  const resetView = () => { const model = modelRef.current; if (!model) return; model.camera.position.copy(model.defaultPosition); model.controls.target.copy(model.defaultTarget); model.controls.update(); setSelectedPart(null); };
  const selectedTask = INSPECTION_TASKS.find(task => task.partId === selectedPart); const visibleTasks = workFilter === 'ALL' ? allowedTasks : allowedTasks.filter(task => task.partId === workFilter);
  return <div className={`overflow-hidden rounded-xl border border-slate-200 bg-white ${compact ? '' : 'shadow-sm'}`}><div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2"><div className="min-w-0"><b className="block text-sm text-slate-800">{text ? 'แบบจำลองห้อง 3 มิติ' : '3D Cutaway Room'}</b><span className="text-xs text-slate-500">{room === 'COMMON' ? (text ? 'พื้นที่ส่วนกลาง' : 'Common Area') : `${text ? 'ห้อง' : 'Room'} ${room}`} · {text ? 'แตะส่วนอาคารเพื่อเลือก' : 'Select a mapped part'}</span></div><div className="flex flex-wrap items-center gap-1.5"><button type="button" aria-expanded={controlsOpen} onClick={() => setControlsOpen(value => !value)} className="rounded-lg border border-slate-200 px-2 py-2 text-xs">{text ? 'ตัวควบคุม' : 'Controls'} {controlsOpen ? '−' : '+'}</button>{controlsOpen && <><select aria-label={text ? 'ตัวกรองงานตรวจ' : 'Inspection work filter'} value={workFilter} onChange={event => { setWorkFilter(event.target.value); setSelectedPart(null); }} className="max-w-52 rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs"><option value="ALL">{text ? 'แสดงทุกงาน' : 'All Works'}</option>{allowedTasks.map(task => <option key={task.partId} value={task.partId}>{text ? task.th : task.en}</option>)}</select><button type="button" aria-pressed={mode === 'status'} onClick={() => setMode('status')} className={`rounded-lg border px-2 py-2 text-xs ${mode === 'status' ? 'border-emerald-500 bg-emerald-50 text-emerald-800' : 'border-slate-200 text-slate-500'}`}>{text ? 'สถานะ' : 'Status'}</button><button type="button" aria-pressed={mode === 'realistic'} onClick={() => setMode('realistic')} className={`rounded-lg border px-2 py-2 text-xs ${mode === 'realistic' ? 'border-sky-500 bg-sky-50 text-sky-800' : 'border-slate-200 text-slate-500'}`}>{text ? 'วัสดุ' : 'Materials'}</button><button type="button" onClick={resetView} title={text ? 'รีเซ็ตมุมมอง' : 'Reset camera'} className="rounded-lg border border-slate-200 px-2 py-2 text-slate-600"><RotateCcw size={15}/></button></>}</div></div>
    <div className="grid md:grid-cols-[minmax(0,1.3fr)_minmax(250px,.9fr)]"><div ref={canvasHost} className="relative h-[280px] touch-none bg-slate-100 sm:h-[360px]">{viewerState === 'loading' && <div className="absolute inset-0 z-10 grid place-items-center text-xs text-slate-500">{text ? 'กำลังโหลดโมเดล…' : 'Loading model…'}</div>}{viewerState === 'fallback' && <div className="absolute inset-0 z-10 grid place-items-center bg-gradient-to-br from-slate-100 to-slate-300 p-5"><div className="relative h-44 w-56 -skew-y-6 rounded-lg border-2 border-slate-500 bg-white/80 shadow-2xl"><div className="absolute inset-x-4 top-4 h-14 border border-slate-400 bg-sky-100"/><div className="absolute bottom-4 left-4 h-14 w-20 border border-slate-400 bg-amber-100"/><div className="absolute bottom-4 right-4 h-14 w-16 border border-slate-400 bg-cyan-100"/><span className="absolute -bottom-8 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] text-slate-600">{text ? 'อินเทอร์เน็ตไม่พร้อม · ใช้รายการงานได้' : '3D library unavailable · use task list'}</span></div></div>}{tooltip && viewerState === 'ready' && <span className="pointer-events-none absolute z-10 rounded-lg bg-slate-900 px-2 py-1 text-[10px] text-white" style={{ left: Math.min(tooltip.x + 10, 170), top: Math.max(tooltip.y - 4, 4) }}>{tooltip.label}</span>}{selectedTask && <div className="absolute bottom-2 left-2 z-10 flex max-w-[95%] items-center gap-2 rounded-xl bg-slate-900/95 px-3 py-2 text-[10px] text-white shadow-lg"><span className="truncate">{text ? selectedTask.th : selectedTask.en}</span><b className="shrink-0 rounded-full px-2 py-0.5" style={{ backgroundColor: taskStatusColor(taskStates[selectedTask.th] || taskStates[selectedTask.en] || '') }}>{taskStates[selectedTask.th] || taskStates[selectedTask.en] || (text ? 'ยังไม่เริ่ม' : 'Not started')}</b></div>}</div>
      <div className="max-h-[360px] overflow-y-auto border-t border-slate-100 p-2 md:border-l md:border-t-0"><div className="mb-2 flex items-center justify-between px-1"><button type="button" aria-expanded={tasksOpen} onClick={() => setTasksOpen(value => !value)} className="text-left text-xs font-bold uppercase tracking-wide text-slate-500">{workFilter === 'ALL' ? (text ? `รายการตรวจ ${allowedTasks.length} รายการ` : `${allowedTasks.length} inspection tasks`) : (text ? 'งานที่เลือก' : 'Selected work item')} {tasksOpen ? '−' : '+'}</button><span className="text-[10px] text-slate-400">{selectedTask ? (text ? selectedTask.th : selectedTask.en) : ''}</span></div>{tasksOpen && <div className="space-y-1">{visibleTasks.map(task => { const status = taskStates[task.th] || taskStates[task.en] || ''; const color = taskStatusColor(status); return <button type="button" key={task.partId} onClick={() => setSelectedPart(selectedPart === task.partId ? null : task.partId)} className={`flex w-full items-start gap-2 rounded-lg border p-2.5 text-left transition ${selectedPart === task.partId ? 'border-sky-400 bg-sky-50' : 'border-transparent hover:bg-slate-50'}`}><span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md text-[10px] font-bold text-white" style={{ backgroundColor: color }}>{status === 'Pass' || status === 'Completed' || status === 'ตรวจแล้ว' ? <CheckCircle2 size={13}/> : <span>{INSPECTION_TASKS.indexOf(task) + 1}</span>}</span><span className="min-w-0 flex-1"><span className="block text-xs font-medium leading-5 text-slate-700">{text ? task.th : task.en}</span><span className="block text-[10px]" style={{ color }}>{status || (text ? 'ยังไม่เริ่ม' : 'Not started')}</span></span></button>; })}</div>}</div></div>
    <div className="flex flex-wrap gap-3 border-t border-slate-100 px-3 py-2 text-[9px] text-slate-500"><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-green-500"/>{text ? 'ตรวจแล้ว' : 'Inspected'}</span><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-yellow-500"/>{text ? 'กำลังดำเนินการ' : 'In progress'}</span><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-red-500"/>{text ? 'ไม่ผ่าน' : 'Fail'}</span><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-slate-400"/>{text ? 'ยังไม่เริ่ม' : 'Not started'}</span></div>
  </div>;
}
