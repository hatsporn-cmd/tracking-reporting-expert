import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const supabaseConfigured = Boolean(url && publishableKey);
export const supabase = supabaseConfigured
  ? createClient(url, publishableKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : null;
export const STORAGE_BUCKET = 'trex-project-files';
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

const assertClient = () => {
  if (!supabase) throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.');
  return supabase;
};
const dbError = error => { if (error) throw error; };
const normalizedDate = value => {
  if (!value) return null;
  const match = String(value).match(/^\d{4}-\d{2}-\d{2}/);
  if (match) return match[0];
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const roomFloor = room => room === 'COMMON' ? '1' : (String(room || '').match(/\d/)?.[0] || 'unknown');
const safePart = value => String(value || 'unknown').replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 100) || 'unknown';
const withoutDataUrl = value => {
  if (Array.isArray(value)) return value.map(withoutDataUrl);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'dataUrl').map(([key, item]) => [key, withoutDataUrl(item)]));
};
const stripEvidenceData = record => ({ ...withoutDataUrl(record), evidence: (record.evidence || []).map(file => ({ id: file.id, name: file.name, type: file.type, mimeType: file.mimeType, size: file.size, storagePath: file.storagePath })) });

export async function signInWithEmail(email, password) {
  const client = assertClient();
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  dbError(error);
  return data;
}

export async function signOutSupabase() {
  const client = assertClient();
  const { error } = await client.auth.signOut();
  dbError(error);
}

export async function loadRemoteWorkspace(currentProjectId) {
  const client = assertClient();
  const { data: memberships, error: membershipsError } = await client.from('project_memberships').select('project_id,user_id,role');
  dbError(membershipsError);
  if (!memberships?.length) throw new Error('Your account is not assigned to any T-REX project yet. Ask the project administrator to add your project membership.');
  const projectIds = [...new Set(memberships.map(item => item.project_id))];
  const [projectResult, requestResult, eventResult, evidenceResult, documentResult, draftResult, auxiliaryResult] = await Promise.all([
    client.from('projects').select('*').in('id', projectIds),
    client.from('inspection_requests').select('*').in('project_id', projectIds),
    client.from('inspection_events').select('*').in('project_id', projectIds),
    client.from('inspection_evidence').select('*').in('project_id', projectIds),
    client.from('project_documents').select('*').in('project_id', projectIds),
    client.from('inspection_drafts').select('*').in('project_id', projectIds),
    client.from('project_auxiliary_records').select('*').in('project_id', projectIds),
  ]);
  [projectResult, requestResult, eventResult, evidenceResult, documentResult, draftResult, auxiliaryResult].forEach(result => dbError(result.error));

  const evidenceRows = evidenceResult.data || [];
  const documentRows = documentResult.data || [];
  const storageFiles = [...evidenceRows, ...documentRows.filter(file => file.storage_path).map(file => ({ id: `document:${file.id}`, storage_path: file.storage_path }))];
  const signedEntries = await Promise.all(storageFiles.map(async file => {
    const { data, error } = await client.storage.from(STORAGE_BUCKET).createSignedUrl(file.storage_path, 3600);
    return [file.id, { ...file, signedUrl: error ? '' : data?.signedUrl || '' }];
  }));
  const signedEvidence = new Map(signedEntries);
  const eventEvidence = new Map();
  const draftEvidence = new Map();
  for (const file of evidenceRows) {
    const signed = signedEvidence.get(file.id);
    const item = { id: file.id, name: file.file_name, type: file.mime_type, mimeType: file.mime_type, size: file.file_size, storagePath: file.storage_path, dataUrl: signed?.signedUrl || '' };
    if (file.inspection_id) eventEvidence.set(file.inspection_id, [...(eventEvidence.get(file.inspection_id) || []), item]);
    else if (file.request_id) { const key = `${file.request_id}:${file.room}`; draftEvidence.set(key, [...(draftEvidence.get(key) || []), item]); }
  }
  const projects = (projectResult.data || []).map(project => ({ id: project.id, name: project.name, location: project.location, rooms: project.room_count, floors: project.floor_count, featured: project.id === 'PJ00888' }));
  const requests = await Promise.all((requestResult.data || []).map(async row => {
    const references = await Promise.all((Array.isArray(row.reference_files) ? row.reference_files : []).map(async file => {
      if (typeof file === 'string' || !file?.storagePath) return file;
      const { data, error } = await client.storage.from(STORAGE_BUCKET).createSignedUrl(file.storagePath, 3600);
      return { ...file, url: error ? '' : data?.signedUrl || '' };
    }));
    const base = row.record_json || {};
    return { ...base, id: row.id, projectId: row.project_id, requestNo: row.request_no, rev: row.revision, rootId: row.revision, stage: row.stage, requestedWorks: row.requested_works || [], appointment: row.appointment_date, time: row.appointment_time || '', coordinator: row.coordinator, rooms: row.rooms || [], status: row.status, referenceFiles: references, attachmentNames: references.map(item => typeof item === 'string' ? item : item.name).filter(Boolean), createdAt: row.created_at };
  }));
  const events = (eventResult.data || []).map(row => ({ ...(row.record_json || {}), id: row.id, projectId: row.project_id, requestId: row.request_id, requestNo: row.request_no, room: row.room, stage: row.stage, requestedWorks: row.requested_works || [], date: row.inspection_date, recorder: row.inspector, result: row.result, checklist: row.checklist || {}, note: row.note, reviseDoc: row.revision_note, evidence: eventEvidence.get(row.id) || [] }));
  const documents = documentRows.map(row => ({ ...(row.metadata || {}), id: row.id, projectId: row.project_id, documentNo: row.document_no, name: row.name, type: row.document_type, requestNo: row.request_no, building: row.building, floor: row.floor, room: row.room, trade: row.trade, revision: row.revision, date: row.document_date, status: row.status, storagePath: row.storage_path, mimeType: row.mime_type, size: row.file_size ? `${Math.round(row.file_size / 1024)} KB` : '', dataUrl: row.storage_path ? signedEvidence.get(`document:${row.id}`)?.signedUrl || '' : '' }));
  const drafts = (draftResult.data || []).map(row => ({ ...(row.payload || {}), id: row.id, projectId: row.project_id, requestId: row.request_id, room: row.room, evidence: draftEvidence.get(`${row.request_id}:${row.room}`) || row.payload?.evidence || [], savedAt: row.updated_at }));
  const auxiliary = auxiliaryResult.data || [];
  const currentMembership = memberships.find(item => item.project_id === currentProjectId) || memberships[0];
  return {
    memberships,
    projects,
    data: {
      user: null,
      currentProject: projects.some(item => item.id === currentProjectId) ? currentProjectId : currentMembership.project_id,
      requests, events, docs: documents,
      drafts,
      packs: auxiliary.filter(item => item.record_type === 'claim_evidence_pack').map(item => item.payload),
      reports: auxiliary.filter(item => item.record_type === 'generated_report').map(item => item.payload),
      notifications: [],
    },
  };
}

export async function uploadProjectFile({ projectId, building = 'Building A', floor = '1', room = 'COMMON', folder = 'reference-files', file, id = crypto.randomUUID() }) {
  const client = assertClient();
  if (!file || file.size > MAX_FILE_BYTES) throw new Error(`${file?.name || 'File'} exceeds the 5 MB limit.`);
  const path = [projectId, building, `Floor-${floor}`, `Room-${room}`, folder, `${safePart(id)}_${safePart(file.name)}`].map(safePart).join('/');
  const { data, error } = await client.storage.from(STORAGE_BUCKET).upload(path, file, { upsert: true, contentType: file.type || 'application/octet-stream' });
  dbError(error);
  const { data: signed, error: signedError } = await client.storage.from(STORAGE_BUCKET).createSignedUrl(data.path, 3600);
  return { id, name: file.name, type: file.type || 'application/octet-stream', mimeType: file.type || 'application/octet-stream', size: file.size, storagePath: data.path, url: signedError ? '' : signed?.signedUrl || '' };
}

async function uploadBase64Evidence(projectId, event, file) {
  if (file.storagePath || !file.dataUrl?.startsWith('data:')) return file;
  const response = await fetch(file.dataUrl);
  const blob = await response.blob();
  if (blob.size > MAX_FILE_BYTES) throw new Error(`${file.name || 'Evidence file'} exceeds the 5 MB limit.`);
  const uploaded = await uploadProjectFile({ projectId, building: event.building || 'Building A', floor: event.floor || roomFloor(event.room), room: event.room, folder: 'inspection-evidence', file: new File([blob], file.name || 'evidence.jpg', { type: file.type || blob.type }), id: file.id });
  return { ...file, ...uploaded, dataUrl: file.dataUrl };
}

async function upsertRows(table, rows) {
  if (!rows.length) return;
  const { error } = await assertClient().from(table).upsert(rows, { onConflict: 'id' });
  dbError(error);
}

async function deleteIds(table, ids) {
  if (!ids.length) return;
  const { error } = await assertClient().from(table).delete().in('id', ids);
  dbError(error);
}

const sameRecord = (left, right) => JSON.stringify(left) === JSON.stringify(right);
function diffRecords(before = [], after = []) {
  const previous = new Map(before.map(item => [String(item.id), item]));
  const next = new Map(after.map(item => [String(item.id), item]));
  return {
    upserts: after.filter(item => !previous.has(String(item.id)) || !sameRecord(previous.get(String(item.id)), item)),
    removed: before.filter(item => !next.has(String(item.id))),
  };
}

export async function persistWorkspaceDiff(before, after) {
  const persisted = JSON.parse(JSON.stringify(after));
  const changedRequests = diffRecords(before.requests, after.requests);
  const changedEvents = diffRecords(before.events, after.events);
  const changedDocs = diffRecords(before.docs, after.docs);
  const changedDrafts = diffRecords(before.drafts, after.drafts);
  const changedPacks = diffRecords(before.packs, after.packs);
  const changedReports = diffRecords(before.reports, after.reports);

  const requestRows = changedRequests.upserts.map(item => ({ id: String(item.id), project_id: String(item.projectId), request_no: item.requestNo, revision: String(item.rev ?? item.rootId ?? ''), stage: item.stage || '', requested_works: item.requestedWorks || [], appointment_date: normalizedDate(item.appointment), appointment_time: item.time || null, coordinator: item.coordinator || '', rooms: item.rooms || [], status: item.status || 'Scheduled', reference_files: item.referenceFiles || item.attachmentNames || [], record_json: withoutDataUrl(item), created_at: item.createdAt || new Date().toISOString() }));
  await upsertRows('inspection_requests', requestRows);
  await deleteIds('inspection_requests', changedRequests.removed.map(item => String(item.id)));

  const evidenceRows = [];
  const eventRows = [];
  for (const event of changedEvents.upserts) {
    const projectId = String(event.projectId);
    const files = [];
    for (const file of event.evidence || []) {
      const uploaded = await uploadBase64Evidence(projectId, event, file);
      files.push(uploaded);
      if (uploaded.storagePath) evidenceRows.push({ id: String(uploaded.id), project_id: projectId, inspection_id: String(event.id), request_id: event.requestId || null, room: String(event.room), task_name: event.stage || '', file_name: uploaded.name, mime_type: uploaded.mimeType || uploaded.type, file_size: uploaded.size || 0, storage_path: uploaded.storagePath });
    }
    const savedEvent = persisted.events.find(item => String(item.id) === String(event.id));
    if (savedEvent) savedEvent.evidence = files;
    eventRows.push({ id: String(event.id), project_id: projectId, request_id: event.requestId || null, request_no: event.requestNo || '', room: String(event.room), stage: event.stage || '', requested_works: event.requestedWorks || [], inspection_date: normalizedDate(event.date || event.savedAt), inspector: event.recorder || '', result: event.result || 'Pending', checklist: event.checklist || {}, note: event.note || '', revision_note: event.reviseDoc || '', record_json: { ...stripEvidenceData(event), evidence: files.map(file => ({ id: file.id, name: file.name, type: file.type, size: file.size, storagePath: file.storagePath })) }, created_at: event.savedAt || new Date().toISOString() });
  }
  await upsertRows('inspection_events', eventRows);
  await upsertRows('inspection_evidence', evidenceRows);
  await deleteIds('inspection_events', changedEvents.removed.map(item => String(item.id)));

  const documentRows = [];
  for (const item of changedDocs.upserts) {
    let file = item;
    if (item.dataUrl?.startsWith('data:') && !item.storagePath) {
      const blob = await (await fetch(item.dataUrl)).blob();
      const uploaded = await uploadProjectFile({ projectId: item.projectId, building: item.building, floor: item.floor, room: item.room, folder: 'documents', file: new File([blob], item.name || 'document', { type: item.mimeType || blob.type }), id: item.id });
      file = { ...item, ...uploaded, dataUrl: item.dataUrl };
    }
    documentRows.push({ id: String(file.id), project_id: String(file.projectId), document_no: file.documentNo || file.doc_no || '', name: file.name, document_type: file.type || 'Other', request_no: file.requestNo || '', building: file.building || '', floor: String(file.floor || ''), room: String(file.room || ''), trade: file.trade || '', revision: file.revision || '', document_date: normalizedDate(file.date || file.uploadedAt), status: file.status || 'Active', file_name: file.name || '', mime_type: file.mimeType || file.type || 'application/octet-stream', file_size: Number(file.fileSize || 0), storage_path: file.storagePath || null, metadata: withoutDataUrl(file), uploaded_by: null });
    Object.assign(persisted.docs.find(record => String(record.id) === String(file.id)) || {}, file);
  }
  await upsertRows('project_documents', documentRows);
  await deleteIds('project_documents', changedDocs.removed.map(item => String(item.id)));

  const draftRows = [];
  for (const draft of changedDrafts.upserts) {
    const files = [];
    for (const file of draft.evidence || []) {
      const uploaded = await uploadBase64Evidence(String(draft.projectId), draft, file);
      files.push(uploaded);
      if (uploaded.storagePath) evidenceRows.push({ id: String(uploaded.id), project_id: String(draft.projectId), inspection_id: null, request_id: draft.requestId || null, room: String(draft.room), task_name: draft.stage || '', file_name: uploaded.name, mime_type: uploaded.mimeType || uploaded.type, file_size: uploaded.size || 0, storage_path: uploaded.storagePath });
    }
    const savedDraft = persisted.drafts.find(item => String(item.id) === String(draft.id));
    if (savedDraft) savedDraft.evidence = files;
    draftRows.push({ id: String(draft.id), project_id: String(draft.projectId), request_id: draft.requestId || null, room: String(draft.room || ''), payload: { ...withoutDataUrl(draft), evidence: files.map(file => ({ id: file.id, name: file.name, type: file.type, size: file.size, storagePath: file.storagePath })) }, updated_by: null, created_at: draft.savedAt || new Date().toISOString() });
  }
  await upsertRows('inspection_evidence', evidenceRows);
  await upsertRows('inspection_drafts', draftRows);
  await deleteIds('inspection_drafts', changedDrafts.removed.map(item => String(item.id)));

  const auxiliary = [
    ...changedPacks.upserts.map(item => ({ id: `pack:${item.id}`, project_id: String(item.projectId), record_type: 'claim_evidence_pack', payload: item })),
    ...changedReports.upserts.map(item => ({ id: `report:${item.id}`, project_id: String(item.projectId || after.currentProject), record_type: 'generated_report', payload: item })),
  ];
  await upsertRows('project_auxiliary_records', auxiliary);
  await deleteIds('project_auxiliary_records', [...changedPacks.removed.map(item => `pack:${item.id}`), ...changedReports.removed.map(item => `report:${item.id}`)]);
  return persisted;
}
