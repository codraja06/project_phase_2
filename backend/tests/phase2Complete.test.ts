import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app';
import { env } from '../src/config/env';
import { User } from '../src/models/User';
import { Complaint } from '../src/models/Complaint';
import { DepartmentRule } from '../src/models/DepartmentRule';
import { SlaPolicy } from '../src/models/SlaPolicy';
import { generateToken } from '../src/utils/jwt';

describe('Phase 2 Complete APIs (feedback, reopening, bulk, officer deactivation, SLA, admin, privacy)', () => {
  let admin: any, officer: any, otherOfficer: any, citizen: any;
  let adminToken: string, officerToken: string, otherOfficerToken: string, citizenToken: string;
  let complaint: any, otherDeptComplaint: any;
  const stamp = Date.now();
  const deptA = `Phase2 Roads ${stamp}`;
  const deptB = `Phase2 Water ${stamp}`;

  beforeAll(async () => {
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    admin = await User.create({ name: 'Test Admin', email: `p2-admin-${stamp}@example.test`, role: 'authority', isAdmin: true, department: deptA });
    officer = await User.create({ name: 'Test Officer', email: `p2-officer-${stamp}@example.test`, role: 'authority', isAdmin: false, department: deptA });
    otherOfficer = await User.create({ name: 'Other Officer', email: `p2-other-${stamp}@example.test`, role: 'authority', isAdmin: false, department: deptB });
    citizen = await User.create({ name: 'Test Citizen', email: `p2-citizen-${stamp}@example.test`, role: 'citizen' });

    adminToken = generateToken({ userId: String(admin._id), role: 'authority', sessionVersion: 0 });
    officerToken = generateToken({ userId: String(officer._id), role: 'authority', sessionVersion: 0 });
    otherOfficerToken = generateToken({ userId: String(otherOfficer._id), role: 'authority', sessionVersion: 0 });
    citizenToken = generateToken({ userId: String(citizen._id), role: 'citizen', sessionVersion: 0 });

    await DepartmentRule.create({ category: `p2cat_${stamp}`, department: deptA, enabled: true, updatedBy: admin._id });

    complaint = await Complaint.create({
      title: 'Test Pothole',
      description: 'Large pothole for phase 2 lifecycle verification.',
      category: `p2cat_${stamp}`,
      imageUrl: 'https://example.test/pothole.jpg',
      latitude: 13.08,
      longitude: 80.27,
      createdBy: citizen._id,
      assignedDepartment: deptA,
      status: 'Resolved',
      resolvedAt: new Date(Date.now() - 3600000),
      statusHistory: [{ status: 'Pending', at: new Date(Date.now() - 7200000), by: citizen._id }, { status: 'In Progress', at: new Date(Date.now() - 5400000), by: officer._id }, { status: 'Resolved', at: new Date(Date.now() - 3600000), by: officer._id }],
    });

    otherDeptComplaint = await Complaint.create({
      title: 'Test Water Leak',
      description: 'Water pipe leak in another department.',
      category: 'water_leakage',
      imageUrl: 'https://example.test/water.jpg',
      latitude: 13.09,
      longitude: 80.28,
      createdBy: citizen._id,
      assignedDepartment: deptB,
      status: 'Pending',
    });
  }, 20000);

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      if (citizen?._id) await Complaint.deleteMany({ createdBy: citizen._id });
      await SlaPolicy.deleteMany({ department: deptA });
      if (admin?._id) await DepartmentRule.deleteMany({ updatedBy: admin._id });
      const ids = [admin?._id, officer?._id, otherOfficer?._id, citizen?._id].filter(Boolean);
      if (ids.length) await User.deleteMany({ _id: { $in: ids } });
      await mongoose.disconnect();
    }
  });

  it('enforces admin-only guards on admin endpoints', async () => {
    for (const url of ['/api/admin/officers', '/api/admin/departments', '/api/admin/sla', '/api/admin/notifications', '/api/admin/health']) {
      expect((await request(app).get(url).auth(citizenToken, { type: 'bearer' })).status).toBe(403);
      expect((await request(app).get(url).auth(officerToken, { type: 'bearer' })).status).toBe(403);
      expect((await request(app).get(url).auth(adminToken, { type: 'bearer' })).status).toBe(200);
    }
  });

  it('supports citizen feedback and reopening with preserved resolution history', async () => {
    const fb = await request(app)
      .post(`/api/complaints/${complaint._id}/feedback`)
      .auth(citizenToken, { type: 'bearer' })
      .send({ rating: 2, issueFixed: false, comment: 'Still cracked after patching.' });
    expect(fb.status).toBe(200);
    expect(fb.body.data.feedback.rating).toBe(2);
    expect(fb.body.data.feedback.issueFixed).toBe(false);

    const reopenReq = await request(app)
      .post(`/api/complaints/${complaint._id}/reopen-request`)
      .auth(citizenToken, { type: 'bearer' })
      .send({ reason: 'The pothole reappeared after light rain today.' });
    expect(reopenReq.status).toBe(200);
    expect(reopenReq.body.data.reopenRequest.status).toBe('pending');

    // Officer from another department must not review this reopening request
    const denied = await request(app)
      .patch(`/api/management/complaints/${complaint._id}/reopen-review`)
      .auth(otherOfficerToken, { type: 'bearer' })
      .send({ decision: 'accepted', note: 'Unauthorized attempt.' });
    expect(denied.status).toBe(404);

    // Authorized officer accepts reopening -> returns to In Progress and preserves previous resolution
    const accepted = await request(app)
      .patch(`/api/management/complaints/${complaint._id}/reopen-review`)
      .auth(officerToken, { type: 'bearer' })
      .send({ decision: 'accepted', note: 'Confirmed issue requires additional repair.' });
    expect(accepted.status).toBe(200);
    expect(accepted.body.data.status).toBe('In Progress');
    expect(accepted.body.data.resolvedAt).toBeNull();
    expect(accepted.body.data.resolutionHistory).toHaveLength(1);
  });

  it('validates bulk operations per department and returns separate succeeded/failed lists', async () => {
    const res = await request(app)
      .post('/api/authority/complaints/bulk')
      .auth(officerToken, { type: 'bearer' })
      .send({ ids: [String(complaint._id), String(otherDeptComplaint._id)], action: 'verify' });
    expect(res.status).toBe(200);
    expect(res.body.data.succeeded.map((s: any) => s.id)).toEqual([String(complaint._id)]);
    expect(res.body.data.failed.map((f: any) => f.id)).toEqual([String(otherDeptComplaint._id)]);
  });

  it('supports SLA CRUD and escalation check without inventing defaults', async () => {
    const saved = await request(app)
      .put('/api/admin/sla')
      .auth(adminToken, { type: 'bearer' })
      .send({ department: deptA, category: '*', severity: 'any', acknowledgementHours: 1, resolutionHours: 2, escalationHours: 1 });
    expect(saved.status).toBe(200);

    const check = await request(app)
      .post('/api/admin/sla/check-escalations')
      .auth(adminToken, { type: 'bearer' });
    expect(check.status).toBe(200);
    expect(typeof check.body.data.checked).toBe('number');
  });

  it('exports citizen personal data safely without secrets', async () => {
    const exp = await request(app).get('/api/auth/me/export').auth(citizenToken, { type: 'bearer' });
    expect(exp.status).toBe(200);
    expect(exp.body.data.account.password).toBeUndefined();
    expect(exp.body.data.complaints.length).toBeGreaterThanOrEqual(2);
  });

  it('deactivates officer accounts and immediately revokes access', async () => {
    const deactivated = await request(app)
      .patch(`/api/admin/officers/${otherOfficer._id}`)
      .auth(adminToken, { type: 'bearer' })
      .send({ isActive: false });
    expect(deactivated.status).toBe(200);
    expect(deactivated.body.data.isActive).toBe(false);

    const blocked = await request(app).get('/api/authority/complaints').auth(otherOfficerToken, { type: 'bearer' });
    expect([401, 403]).toContain(blocked.status);
  });

  it('keeps internal officer notes strictly hidden from citizen APIs', async () => {
    const added = await request(app)
      .post(`/api/management/complaints/${complaint._id}/notes`)
      .auth(officerToken, { type: 'bearer' })
      .send({ text: 'Internal crew coordination note: bring cold patch mix.' });
    expect(added.status).toBe(201);
    expect(added.body.data.internalNotes?.length).toBe(1);

    const officerView = await request(app).get(`/api/authority/complaints/${complaint._id}`).auth(officerToken, { type: 'bearer' });
    expect(officerView.status).toBe(200);
    expect(officerView.body.data.internalNotes?.length).toBe(1);

    const citizenView = await request(app).get(`/api/complaints/${complaint._id}`).auth(citizenToken, { type: 'bearer' });
    expect(citizenView.status).toBe(200);
    expect(citizenView.body.data.internalNotes).toBeUndefined();

    const exp = await request(app).get('/api/auth/me/export').auth(citizenToken, { type: 'bearer' });
    expect(exp.status).toBe(200);
    expect(exp.body.data.complaints.every((c: any) => c.internalNotes === undefined)).toBe(true);
  });

  it('prevents duplicate submissions with clientSubmissionId and enforces admin overview/users/retention/unassigned guards', async () => {
    const idemp = `idem-${stamp}-abc123`;
    const body = {
      title: 'Idempotent Test Report',
      description: 'Testing rapid duplicate submit protection.',
      category: `p2cat_${stamp}`,
      imageUrl: 'https://example.test/idem.jpg',
      latitude: 13.081,
      longitude: 80.271,
      address: 'Test Street',
      clientSubmissionId: idemp,
    };
    const first = await request(app).post('/api/complaints').auth(citizenToken, { type: 'bearer' }).send(body);
    const second = await request(app).post('/api/complaints').auth(citizenToken, { type: 'bearer' }).send(body);
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body.data._id).toBe(first.body.data._id);

    expect((await request(app).get('/api/authority/complaints?unassigned=true').auth(officerToken, { type: 'bearer' })).status).toBe(403);
    expect((await request(app).get('/api/authority/complaints?unassigned=true').auth(adminToken, { type: 'bearer' })).status).toBe(200);
    expect((await request(app).get('/api/authority/complaints?severity=unavailable').auth(adminToken, { type: 'bearer' })).status).toBe(200);

    for (const url of ['/api/admin/overview', '/api/admin/users', '/api/admin/data-retention']) {
      expect((await request(app).get(url).auth(citizenToken, { type: 'bearer' })).status).toBe(403);
      expect((await request(app).get(url).auth(officerToken, { type: 'bearer' })).status).toBe(403);
      expect((await request(app).get(url).auth(adminToken, { type: 'bearer' })).status).toBe(200);
    }
  });
});
