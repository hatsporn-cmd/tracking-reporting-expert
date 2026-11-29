#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const BUCKET = 'trex-project-files';
const [inputPath] = process.argv.slice(2);
const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!inputPath) throw new Error('Usage: node scripts/import-trex-backup.mjs <trex-local-backup.json>');
if (!supabaseUrl || !serviceKey) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in this terminal session first.');

const backup = JSON.parse(await readFile(resolve(inputPath), 'utf8'));
if (backup.format !== 'trex-local-backup-v1' || !backup.data || !Array.isArray(backup.projects)) {
  throw new Error('This file is not a T-REX local backup v1. Download it from the app profile menu.');
}
const data = backup.data;
const headers = {
  apikey: serviceKey,
  authorization: `Bearer ${serviceKey}`,
  'content-type': 'application/json',
};

async function rest(table, rows) {
  if (!rows.length) return;
  const response = await fetch(`${supabaseUrl}/rest/v1/${table}?on_conflict=id`, {
    method: 'POST',
    headers: { ...headers, prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(rows),
  });
  if (!response.ok) throw new Error(`${table}: ${response.status} ${await response.text()}`);
}

function cleanRecord(record, excluded = []) {
  const result = { ...record };
  for (const key of excluded) delete result[key];
  return result;
}

function localDate(value) {
  const match = String(value || '').match(/^\d{4}-\d{2}-\d{2}/);
  if (match) return match[0];
  const date = new Date(value || '');
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function safeSegment(value) {
  return String(value || 'unknown').replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 100) || 'unknown';
}

async function uploadDataUrl(projectId, building, floor, room, folder, file) {
  const match = String(file?.dataUrl || '').match(/^data:([^;,]+);base64,([\s\S]+)$/);
  if (!match) return null;
  const mimeType = file.mimeType || match[1] || file.type || 'application/octet-stream';
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length) return null;
  if (bytes.length > MAX_FILE_BYTES) throw new Error(`${file.name || 'Evidence file'} exceeds the 5 MB Storage limit.`);
  const filename = `${safeSegment(file.id || randomUUID())}_${safeSegment(basename(file.name || 'evidence'))}`;
  const path = [projectId, building || 'Building-A', floor || 'unknown-floor', room || 'unknown-room', folder, filename]
    .map(safeSegment).join('/');
  const response = await fetch(`${supabaseUrl}/storage/v1/object/${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`, {
    method: 'POST',
    headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, 'content-type': mimeType, 'x-upsert': 'true' },
    body: bytes,
  });
  if (!response.ok) throw new Error(`Storage upload ${file.name || filename}: ${response.status} ${await response.text()}`);
  return { path, mimeType, size: bytes.length, name: file.name || filename, id: String(file.id || randomUUID()) };
}

const projects = backup.projects.map(project => ({
  id: String(project.id), name: project.name, location: project.location || '',
  room_count: Number(project.rooms || 0), floor_count: Number(project.floors || 1),
}));
await rest('projects', projects);

const requests = (data.requests || []).map(request => ({
  id: String(request.id), project_id: String(request.projectId), request_no: request.requestNo || '',
  revision: String(request.revision ?? request.rev ?? request.rootId ?? ''), stage: request.stage || '',
  requested_works: request.requestedWorks || [], appointment_date: localDate(request.appointment) || localDate(request.createdAt),
  appointment_time: request.time || null, coordinator: request.coordinator || '', rooms: request.rooms || [],
  status: request.status || 'Scheduled', reference_files: request.referenceFiles || request.attachmentNames || [],
  record_json: cleanRecord(request, ['evidence']), created_at: request.createdAt || new Date().toISOString(),
}));
if (requests.some(row => !row.appointment_date)) throw new Error('A request is missing a valid appointment date. Fix the backup before importing.');
await rest('inspection_requests', requests);
const requestIds = new Set(requests.map(row => row.id));

let evidenceCount = 0;
const events = [];
const evidenceRows = [];
for (const event of data.events || []) {
  const projectId = String(event.projectId);
  const room = String(event.room || '');
  const eventId = String(event.id || randomUUID());
  const evidence = [];
  for (const file of event.evidence || []) {
    if (!file.dataUrl) continue;
    const uploaded = await uploadDataUrl(projectId, file.building, file.floor || `Floor-${room.slice(0, 1)}`, room, 'inspection-evidence', file);
    if (!uploaded) continue;
    evidence.push({ id: uploaded.id, name: uploaded.name, type: uploaded.mimeType, size: uploaded.size, storagePath: uploaded.path });
    evidenceRows.push({
      id: uploaded.id, project_id: projectId, inspection_id: eventId, request_id: requestIds.has(String(event.requestId)) ? String(event.requestId) : null,
      room, task_name: event.stage || '', file_name: uploaded.name, mime_type: uploaded.mimeType,
      file_size: uploaded.size, storage_path: uploaded.path,
    });
    evidenceCount++;
  }
  events.push({
    id: eventId, project_id: projectId, request_id: requestIds.has(String(event.requestId)) ? String(event.requestId) : null,
    request_no: event.requestNo || '', room, stage: event.stage || '', requested_works: event.requestedWorks || [],
    inspection_date: localDate(event.date || event.savedAt) || new Date().toISOString().slice(0, 10),
    inspector: event.recorder || '', result: event.result || 'Pending', checklist: event.checklist || {},
    note: event.note || '', revision_note: event.reviseDoc || '',
    record_json: { ...cleanRecord(event, ['evidence']), evidence }, created_at: event.savedAt || new Date().toISOString(),
  });
}
await rest('inspection_events', events);
await rest('inspection_evidence', evidenceRows);

let documentFileCount = 0;
const documents = [];
for (const doc of data.docs || []) {
  const projectId = String(doc.projectId);
  let uploaded = null;
  if (doc.dataUrl) {
    uploaded = await uploadDataUrl(projectId, doc.building, doc.floor, doc.room, 'documents', { ...doc, id: doc.id, name: doc.name });
    if (uploaded) documentFileCount++;
  }
  documents.push({
    id: String(doc.id), project_id: projectId, document_no: doc.documentNo || doc.doc_no || '',
    name: doc.name || '', document_type: doc.type || 'Other', request_no: doc.requestNo || '',
    building: doc.building || '', floor: String(doc.floor || ''), room: String(doc.room || ''),
    trade: doc.trade || '', revision: doc.revision || '', document_date: localDate(doc.date || doc.uploadedAt || doc.updated_at),
    status: doc.status || 'Active', file_name: uploaded?.name || doc.name || '',
    mime_type: uploaded?.mimeType || doc.mimeType || 'application/octet-stream', file_size: uploaded?.size || Number(doc.fileSize || 0),
    storage_path: uploaded?.path || null, metadata: cleanRecord(doc, ['dataUrl']),
  });
}
await rest('project_documents', documents);

const drafts = (data.drafts || []).map(draft => ({
  id: String(draft.id), project_id: String(draft.projectId), request_id: requestIds.has(String(draft.requestId)) ? String(draft.requestId) : null,
  room: String(draft.room || ''), payload: cleanRecord(draft), created_at: draft.savedAt || draft.createdAt || new Date().toISOString(),
  updated_by: null,
}));
await rest('inspection_drafts', drafts);

const auxiliaryRecords = [
  ...(data.packs || []).map(pack => ({ id: `pack:${pack.id}`, project_id: String(pack.projectId || backup.data.currentProject), record_type: 'claim_evidence_pack', payload: pack, created_at: pack.createdAt || new Date().toISOString() })),
  ...(data.reports || []).filter(report => report.projectId || backup.data.currentProject).map(report => ({ id: `report:${report.id || randomUUID()}`, project_id: String(report.projectId || backup.data.currentProject), record_type: 'generated_report', payload: report, created_at: report.createdAt || new Date().toISOString() })),
];
await rest('project_auxiliary_records', auxiliaryRecords);

console.log(`Imported ${projects.length} projects, ${requests.length} requests, ${events.length} inspection events, ${documents.length} documents, ${drafts.length} drafts.`);
console.log(`Uploaded ${evidenceCount} inspection evidence files and ${documentFileCount} document files to private Storage.`);
console.log(`Imported ${auxiliaryRecords.length} ancillary records (packs and saved reports).`);
console.log('No membership was created: create Supabase Auth users first, then assign each project role in project_memberships.');
console.log('The mock user, browser notifications, and generated report packs are not migrated by this script.');
