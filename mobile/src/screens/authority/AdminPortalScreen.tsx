import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TextInput,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../hooks/useAuth';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { AuthorityMobileHeader } from '../../components/AuthorityMobileHeader';
import { FilterChipGroup } from '../../components/FilterChip';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { DepartmentMappingManager } from '../../components/DepartmentMappingManager';
import { AdminAuditPanel } from '../../components/AdminAuditPanel';
import { Disclosure } from '../../components/Disclosure';
import {
  adminApi,
  AdminOverview,
  AdminUserSummary,
  ChatbotMetrics,
  DataRetentionSummary,
  DepartmentSummaryItem,
  IntegrationDescriptor,
  NotificationDeliveryLog,
  OfficerSummary,
  SlaPolicy,
  SystemHealthStatus,
} from '../../api/adminApi';
import { managementApi, DepartmentRule } from '../../api/managementApi';
import { authorityApi } from '../../api/authorityApi';
import { sharePowerBiCsv } from '../../services/powerBiExport';
import { COLORS } from '../../theme/colors';
import { PAGE } from '../../theme/layout';

type AdminTab = 'overview' | 'users' | 'officers' | 'departments' | 'sla' | 'audit' | 'notifications' | 'health' | 'data';

export const AdminPortalScreen = ({ navigation }: any) => {
  const { user } = useAuth();
  const { isWide } = useBreakpoint();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Overview
  const [overview, setOverview] = useState<AdminOverview | null>(null);

  // Users
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | 'citizen' | 'authority'>('all');
  const [userPage, setUserPage] = useState(1);
  const [userPages, setUserPages] = useState(1);
  const [userTotal, setUserTotal] = useState(0);

  // Officers
  const [officers, setOfficers] = useState<OfficerSummary[]>([]);
  const [rules, setRules] = useState<DepartmentRule[]>([]);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newDept, setNewDept] = useState('');
  const [reassignOfficerId, setReassignOfficerId] = useState<string | null>(null);

  // Departments summary
  const [deptSummary, setDeptSummary] = useState<DepartmentSummaryItem[]>([]);
  const [unassignedCount, setUnassignedCount] = useState(0);

  // SLA
  const [slaPolicies, setSlaPolicies] = useState<SlaPolicy[]>([]);
  const [fallbackHours, setFallbackHours] = useState<number | null>(null);
  const [slaDept, setSlaDept] = useState('*');
  const [slaCategory, setSlaCategory] = useState('*');
  const [slaSeverity, setSlaSeverity] = useState<'any' | 'Low' | 'Medium' | 'High'>('any');
  const [slaAck, setSlaAck] = useState('24');
  const [slaRes, setSlaRes] = useState('72');
  const [slaEsc, setSlaEsc] = useState('');

  // Notifications monitor
  const [notifSummary, setNotifSummary] = useState<Record<string, number>>({});
  const [notifRecords, setNotifRecords] = useState<NotificationDeliveryLog[]>([]);
  const [notifFilter, setNotifFilter] = useState('all');

  // Health & Data retention
  const [health, setHealth] = useState<SystemHealthStatus | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationDescriptor[]>([]);
  const [chatMetrics, setChatMetrics] = useState<ChatbotMetrics | null>(null);
  const [retention, setRetention] = useState<DataRetentionSummary | null>(null);

  const loadTab = useCallback(async (target: AdminTab = tab, nextUserPage = userPage) => {
    if (!user?.isAdmin) return;
    setLoading(true);
    setError('');
    try {
      if (target === 'overview') {
        setOverview(await adminApi.getOverview());
      } else if (target === 'users') {
        const res = await adminApi.getUsers({
          role: userRoleFilter,
          search: userSearch.trim() || undefined,
          page: nextUserPage,
        });
        setUsers(res.users);
        setUserPage(res.page);
        setUserPages(res.pages);
        setUserTotal(res.total);
      } else if (target === 'officers') {
        const [list, deptRules] = await Promise.all([
          adminApi.getOfficers(),
          managementApi.getDepartments(),
        ]);
        setOfficers(list);
        setRules(deptRules);
      } else if (target === 'departments') {
        const summary = await adminApi.getDepartmentSummary();
        setDeptSummary(summary.departments);
        setUnassignedCount(summary.unassignedCount);
      } else if (target === 'sla') {
        const res = await adminApi.getSlaPolicies();
        setSlaPolicies(res.policies);
        setFallbackHours(res.fallbackResolutionTargetHours);
      } else if (target === 'notifications') {
        const res = await adminApi.getNotificationMonitor({
          status: notifFilter === 'all' ? undefined : notifFilter,
        });
        setNotifSummary(res.summary);
        setNotifRecords(res.records);
      } else if (target === 'health') {
        const [h, reg, metrics] = await Promise.all([
          adminApi.getSystemHealth(),
          adminApi.getIntegrations(),
          adminApi.getChatbotMetrics(),
        ]);
        setHealth(h);
        setIntegrations(reg);
        setChatMetrics(metrics);
      } else if (target === 'data') {
        setRetention(await adminApi.getDataRetention());
      }
    } catch (e: any) {
      setError(e.message || 'Could not load administrator data.');
    } finally {
      setLoading(false);
    }
  }, [tab, notifFilter, userRoleFilter, userSearch, userPage, user?.isAdmin]);

  useEffect(() => {
    if (tab !== 'audit') void loadTab(tab);
  }, [tab, notifFilter, userRoleFilter, user?.isAdmin]);

  if (!user?.isAdmin) {
    return (
      <SafeAreaView style={PAGE.root}>
        {!isWide && <AuthorityMobileHeader title="Administration" />}
        <View style={{ padding: 24, gap: 12 }}>
          <Text accessibilityRole="header" style={PAGE.title}>Administrator access required</Text>
          <Text style={PAGE.body}>This section is restricted to authorized municipal administrators.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const enabledDepartments = [...new Set(rules.filter(r => r.enabled).map(r => r.department))];

  const createOfficer = async () => {
    setMessage(''); setError('');
    try {
      setLoading(true);
      await adminApi.createOfficer({
        name: newName.trim(), email: newEmail.trim(), phone: newPhone.trim(),
        password: newPassword, department: newDept || undefined,
      });
      setNewName(''); setNewEmail(''); setNewPhone(''); setNewPassword(''); setNewDept('');
      setMessage('Officer account created successfully.');
      await loadTab('officers');
    } catch (e: any) {
      setError(e.message || 'Could not create officer account.');
    } finally { setLoading(false); }
  };

  const assignOfficerDept = async (officer: OfficerSummary, dept: string) => {
    setMessage(''); setError('');
    try {
      setLoading(true);
      await adminApi.updateOfficer(officer._id, { department: dept });
      setReassignOfficerId(null);
      setMessage(`${officer.name} reassigned to ${dept}. Existing sessions revoked.`);
      await loadTab('officers');
    } catch (e: any) {
      setError(e.message || 'Could not reassign department.');
    } finally { setLoading(false); }
  };

  const toggleOfficerActive = async (officer: OfficerSummary) => {
    setMessage(''); setError('');
    try {
      setLoading(true);
      await adminApi.updateOfficer(officer._id, { isActive: officer.isActive === false });
      setMessage(officer.isActive === false ? `${officer.name} reactivated.` : `${officer.name} deactivated and sessions revoked.`);
      await loadTab('officers');
    } catch (e: any) {
      setError(e.message || 'Could not update officer account.');
    } finally { setLoading(false); }
  };

  const toggleUserActive = async (account: AdminUserSummary) => {
    setMessage(''); setError('');
    try {
      setLoading(true);
      await adminApi.updateUser(account._id, { isActive: account.isActive === false });
      setMessage(account.isActive === false ? `${account.name} reactivated.` : `${account.name} deactivated and sessions closed.`);
      await loadTab('users', userPage);
    } catch (e: any) {
      setError(e.message || 'Could not update user account.');
    } finally { setLoading(false); }
  };

  const revokeOfficerSessions = async (officer: OfficerSummary) => {
    setMessage(''); setError('');
    try {
      setLoading(true);
      await adminApi.updateOfficer(officer._id, { revokeSessions: true });
      setMessage(`Active sessions revoked for ${officer.name}.`);
    } catch (e: any) {
      setError(e.message || 'Could not revoke sessions.');
    } finally { setLoading(false); }
  };

  const saveSla = async () => {
    setMessage(''); setError('');
    try {
      setLoading(true);
      await adminApi.saveSlaPolicy({
        department: slaDept.trim() || '*', category: slaCategory.trim().toLowerCase() || '*',
        severity: slaSeverity, acknowledgementHours: Number(slaAck), resolutionHours: Number(slaRes),
        escalationHours: slaEsc.trim() ? Number(slaEsc) : null, enabled: true,
      });
      setMessage('SLA policy saved.');
      await loadTab('sla');
    } catch (e: any) {
      setError(e.message || 'Could not save SLA policy.');
    } finally { setLoading(false); }
  };

  const runEscalations = async () => {
    setMessage(''); setError('');
    try {
      setLoading(true);
      const res = await adminApi.runEscalationCheck();
      setMessage(`Checked ${res.checked} open complaints; escalated ${res.escalated}.`);
    } catch (e: any) {
      setError(e.message || 'Escalation check failed.');
    } finally { setLoading(false); }
  };

  const retryDelivery = async (job: NotificationDeliveryLog) => {
    setMessage(''); setError('');
    try {
      setLoading(true);
      await adminApi.retryNotification(job._id);
      setMessage('Delivery requeued for worker retry.');
      await loadTab('notifications');
    } catch (e: any) {
      setError(e.message || 'Could not requeue delivery.');
    } finally { setLoading(false); }
  };

  const exportCsv = async () => {
    setMessage(''); setError('');
    try {
      setLoading(true);
      const res = await authorityApi.exportPowerBi({});
      await sharePowerBiCsv(res.csv);
      setMessage(`Exported ${res.rowCount} complaint records as Power BI-compatible CSV.`);
    } catch (e: any) {
      setError(e.message || 'CSV export failed.');
    } finally { setLoading(false); }
  };

  const statusTone = (val: string) =>
    val === 'ok' ? 'success' : val === 'degraded' ? 'warning' : 'destructive';

  return (
    <SafeAreaView style={PAGE.root} edges={['top', 'left', 'right']}>
      {!isWide && <AuthorityMobileHeader title="Admin Console" />}
      <ScrollView
        contentContainerStyle={PAGE.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => loadTab(tab)} />}
      >
        <View style={s.header}>
          <View style={{ flex: 1, minWidth: 180 }}>
            <Text style={s.eyebrow}>MUNICIPAL ADMINISTRATION</Text>
            <Text accessibilityRole="header" style={PAGE.title}>Admin Console</Text>
            <Text style={PAGE.body}>Users, officers, departments, SLAs, audit logs, notifications, health and data management.</Text>
          </View>
        </View>

        <FilterChipGroup
          options={[
            { label: 'Overview', value: 'overview' },
            { label: 'Users', value: 'users' },
            { label: 'Officers', value: 'officers' },
            { label: 'Departments', value: 'departments' },
            { label: 'SLA Rules', value: 'sla' },
            { label: 'Audit Logs', value: 'audit' },
            { label: 'Notifications', value: 'notifications' },
            { label: 'Health', value: 'health' },
            { label: 'Data', value: 'data' },
          ]}
          selectedValue={tab}
          onSelect={(val) => { setMessage(''); setError(''); setTab(val as AdminTab); }}
        />

        {!!error && <Text accessibilityRole="alert" style={s.errorBox}>{error}</Text>}
        {!!message && <Text accessibilityLiveRegion="polite" style={s.infoBox}>{message}</Text>}

        {tab === 'overview' && (
          <View style={s.stack}>
            {!overview ? (
              <View style={s.panel}><Text style={PAGE.body}>Loading administration overview…</Text></View>
            ) : (
              <>
                <View style={s.metrics}>
                  <View style={s.metricCard}><Text style={s.metricVal}>{overview.complaints.total}</Text><Text style={s.meta}>Total complaints</Text></View>
                  <View style={s.metricCard}><Text style={[s.metricVal, overview.complaints.unassigned > 0 ? { color: COLORS.primary } : null]}>{overview.complaints.unassigned}</Text><Text style={s.meta}>Unassigned queue</Text></View>
                  <View style={s.metricCard}><Text style={s.metricVal}>{overview.users.activeCitizens}</Text><Text style={s.meta}>Active citizens</Text></View>
                  <View style={s.metricCard}><Text style={s.metricVal}>{overview.users.activeOfficers}</Text><Text style={s.meta}>Active officers</Text></View>
                </View>
                <View style={s.panel}>
                  <Text accessibilityRole="header" style={PAGE.heading}>Operational queues</Text>
                  <Text style={PAGE.body}>Pending: {overview.complaints.pending} · In progress: {overview.complaints.inProgress} · Resolved: {overview.complaints.resolved}</Text>
                  <Text style={PAGE.body}>Escalated open complaints: {overview.complaints.escalated} · Pending reopening requests: {overview.complaints.pendingReopens}</Text>
                  <Text style={PAGE.body}>Active routing rules: {overview.operations.activeRoutingRules} · Active SLA policies: {overview.operations.activeSlaPolicies}</Text>
                  <Text style={PAGE.body}>Failed deliveries: {overview.operations.failedDeliveries} · Pending/retry: {overview.operations.pendingDeliveries} · Account deletion requests: {overview.users.deletionRequests}</Text>
                  <View style={s.rowActions}>
                    <Button title="Review unassigned" size="sm" onPress={() => navigation.navigate('AllComplaints', { unassigned: true })} />
                    <Button title="Manage officers" variant="outline" size="sm" onPress={() => setTab('officers')} />
                    <Button title="System health" variant="outline" size="sm" onPress={() => setTab('health')} />
                  </View>
                  <Text style={s.meta}>Updated: {new Date(overview.generatedAt).toLocaleString()}</Text>
                </View>
              </>
            )}
          </View>
        )}

        {tab === 'users' && (
          <View style={s.stack}>
            <View style={s.panel}>
              <Text accessibilityRole="header" style={PAGE.heading}>User accounts ({userTotal})</Text>
              <View style={s.formGrid}>
                <TextInput
                  accessibilityLabel="Search users"
                  placeholder="Search name or email…"
                  style={s.input}
                  value={userSearch}
                  onChangeText={setUserSearch}
                />
                <Button title="Search" variant="outline" disabled={loading} onPress={() => loadTab('users', 1)} />
              </View>
              <FilterChipGroup
                options={[
                  { label: 'All roles', value: 'all' },
                  { label: 'Citizens', value: 'citizen' },
                  { label: 'Officers', value: 'authority' },
                ]}
                selectedValue={userRoleFilter}
                onSelect={(v) => { setUserPage(1); setUserRoleFilter(v as any); }}
              />
              {users.length === 0 ? (
                <Text style={PAGE.body}>No user accounts match this filter.</Text>
              ) : users.map(u => (
                <View key={u._id} style={s.rowCard}>
                  <View style={{ flex: 1, minWidth: 180, gap: 3 }}>
                    <View style={s.rowTop}>
                      <Text style={s.rowTitle}>{u.name}</Text>
                      <Badge label={u.isAdmin ? 'ADMIN' : u.role.toUpperCase()} variant={u.isAdmin ? 'default' : 'outline'} />
                      <Badge label={u.isActive === false ? 'DEACTIVATED' : 'ACTIVE'} variant={u.isActive === false ? 'destructive' : 'success'} />
                      {u.deletionRequestedAt && <Badge label="DELETION REQUESTED" variant="warning" />}
                    </View>
                    <Text style={PAGE.body}>{u.email}</Text>
                    <Text style={s.meta}>Email verified: {u.emailVerifiedAt ? 'Yes' : 'No'} · Joined {new Date(u.createdAt).toLocaleDateString()}</Text>
                  </View>
                  {!u.isAdmin && (
                    <Button
                      title={u.isActive === false ? 'Reactivate' : 'Deactivate'}
                      variant="outline"
                      size="sm"
                      disabled={loading}
                      onPress={() => toggleUserActive(u)}
                    />
                  )}
                </View>
              ))}
              <View style={PAGE.row}>
                <Button title="Previous" variant="outline" size="sm" disabled={loading || userPage <= 1} onPress={() => loadTab('users', userPage - 1)} />
                <Text style={s.meta}>Page {userPage} of {userPages}</Text>
                <Button title="Next" variant="outline" size="sm" disabled={loading || userPage >= userPages} onPress={() => loadTab('users', userPage + 1)} />
              </View>
            </View>
          </View>
        )}

        {tab === 'officers' && (
          <View style={s.stack}>
            <Disclosure title="Create officer account">
              <View style={s.formGrid}>
                <TextInput accessibilityLabel="New officer name" placeholder="Full name" style={s.input} value={newName} onChangeText={setNewName} />
                <TextInput accessibilityLabel="New officer email" placeholder="Email address" autoCapitalize="none" keyboardType="email-address" style={s.input} value={newEmail} onChangeText={setNewEmail} />
                <TextInput accessibilityLabel="New officer phone" placeholder="Phone (optional)" keyboardType="phone-pad" style={s.input} value={newPhone} onChangeText={setNewPhone} />
                <TextInput accessibilityLabel="New officer password" placeholder="Initial password (min 8 chars)" secureTextEntry style={s.input} value={newPassword} onChangeText={setNewPassword} />
              </View>
              {enabledDepartments.length > 0 && (
                <View style={s.chipWrap}>
                  <Text style={PAGE.body}>Assign department (optional):</Text>
                  <FilterChipGroup
                    options={[{ label: 'Unassigned', value: '' }, ...enabledDepartments.map(d => ({ label: d, value: d }))]}
                    selectedValue={newDept}
                    onSelect={setNewDept}
                  />
                </View>
              )}
              <Button
                title={loading ? 'Creating…' : 'Create officer'}
                disabled={loading || newName.trim().length < 2 || !newEmail.includes('@') || newPassword.length < 8}
                onPress={createOfficer}
              />
            </Disclosure>

            <View style={s.panel}>
              <Text accessibilityRole="header" style={PAGE.heading}>Authorized officers ({officers.length})</Text>
              {officers.length === 0 ? (
                <Text style={PAGE.body}>No officer accounts found.</Text>
              ) : officers.map(officer => (
                <View key={officer._id} style={[s.rowCard, { flexDirection: 'column', alignItems: 'stretch' }]}>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <View style={{ flex: 1, minWidth: 180, gap: 4 }}>
                      <View style={s.rowTop}>
                        <Text style={s.rowTitle}>{officer.name}</Text>
                        {officer.isAdmin && <Badge label="ADMIN" variant="default" />}
                        <Badge label={officer.isActive === false ? 'DEACTIVATED' : 'ACTIVE'} variant={officer.isActive === false ? 'destructive' : 'success'} />
                      </View>
                      <Text style={PAGE.body}>{officer.email}</Text>
                      <Text style={s.meta}>Department: {officer.department || (officer.isAdmin ? 'All departments' : 'Unassigned')}</Text>
                    </View>
                    {!officer.isAdmin && (
                      <View style={s.rowActions}>
                        {enabledDepartments.length > 0 && (
                          <Button
                            title={reassignOfficerId === officer._id ? 'Cancel' : 'Assign dept'}
                            variant="outline"
                            size="sm"
                            onPress={() => setReassignOfficerId(reassignOfficerId === officer._id ? null : officer._id)}
                          />
                        )}
                        <Button
                          title={officer.isActive === false ? 'Reactivate' : 'Deactivate'}
                          variant="outline"
                          size="sm"
                          disabled={loading}
                          onPress={() => toggleOfficerActive(officer)}
                        />
                        <Button
                          title="Revoke sessions"
                          variant="ghost"
                          size="sm"
                          disabled={loading}
                          onPress={() => revokeOfficerSessions(officer)}
                        />
                      </View>
                    )}
                  </View>
                  {reassignOfficerId === officer._id && (
                    <View style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: COLORS.borderLight, gap: 8 }}>
                      <Text style={s.meta}>Select a department from active routing rules (revokes current session):</Text>
                      <View style={s.rowActions}>
                        {enabledDepartments.map(dept => (
                          <Button
                            key={dept}
                            title={dept}
                            variant={officer.department === dept ? 'default' : 'outline'}
                            size="sm"
                            disabled={loading || officer.department === dept}
                            onPress={() => assignOfficerDept(officer, dept)}
                          />
                        ))}
                      </View>
                    </View>
                  )}
                </View>
              ))}
            </View>
          </View>
        )}

        {tab === 'departments' && (
          <View style={s.stack}>
            <View style={s.panel}>
              <View style={PAGE.header}>
                <View>
                  <Text accessibilityRole="header" style={PAGE.heading}>Department overview</Text>
                  <Text style={PAGE.body}>Unassigned complaints awaiting central review: {unassignedCount}</Text>
                </View>
                {unassignedCount > 0 && (
                  <Button title="Review unassigned" variant="outline" size="sm" onPress={() => navigation.navigate('AllComplaints', { unassigned: true })} />
                )}
              </View>
              {deptSummary.map(d => (
                <View key={d.name} style={s.rowCard}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={s.rowTitle}>{d.name}</Text>
                    <Text style={s.meta}>{d.activeOfficers} active officer{d.activeOfficers === 1 ? '' : 's'} · {d.categories.length ? d.categories.map(c => c.replace(/_/g, ' ')).join(', ') : 'No active routing rules'}</Text>
                    <Text style={PAGE.body}>{d.complaints.total} total · {d.complaints.pending} pending · {d.complaints.inProgress} in progress · {d.complaints.resolved} resolved</Text>
                  </View>
                  <Button title="View queue" variant="outline" size="sm" onPress={() => navigation.navigate('AllComplaints', { department: d.name })} />
                </View>
              ))}
            </View>
            <DepartmentMappingManager />
          </View>
        )}

        {tab === 'sla' && (
          <View style={s.stack}>
            <View style={s.panel}>
              <View style={PAGE.header}>
                <View style={{ flex: 1 }}>
                  <Text accessibilityRole="header" style={PAGE.heading}>Configured SLA & escalation rules</Text>
                  <Text style={PAGE.body}>
                    {fallbackHours ? `Environment fallback resolution target: ${fallbackHours} hours.` : 'No default environment SLA target configured. Rules below are explicit database targets.'}
                  </Text>
                </View>
                <Button title="Check escalations" variant="outline" size="sm" disabled={loading || slaPolicies.length === 0} onPress={runEscalations} />
              </View>
              {slaPolicies.length === 0 ? (
                <Text style={PAGE.body}>No SLA policies configured yet. No complaints will be flagged overdue without a configured target.</Text>
              ) : slaPolicies.map(p => (
                <View key={p._id} style={s.rowCard}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={s.rowTitle}>{p.department === '*' ? 'All departments' : p.department} · {p.category === '*' ? 'All categories' : p.category.replace(/_/g, ' ')} · Severity: {p.severity}</Text>
                    <Text style={PAGE.body}>Ack: {p.acknowledgementHours}h · Resolve: {p.resolutionHours}h{p.escalationHours ? ` · Escalate: ${p.escalationHours}h` : ''}</Text>
                  </View>
                  <Button title="Remove" variant="ghost" size="sm" onPress={async () => { await adminApi.deleteSlaPolicy(p._id); await loadTab('sla'); }} />
                </View>
              ))}
            </View>

            <Disclosure title="Add or update SLA policy">
              <View style={s.formGrid}>
                <TextInput accessibilityLabel="SLA department" placeholder="Department or * for all" style={s.input} value={slaDept} onChangeText={setSlaDept} />
                <TextInput accessibilityLabel="SLA category" placeholder="Category or * for all" autoCapitalize="none" style={s.input} value={slaCategory} onChangeText={setSlaCategory} />
                <TextInput accessibilityLabel="Acknowledgement target hours" placeholder="Ack hours (e.g. 24)" keyboardType="numeric" style={s.input} value={slaAck} onChangeText={setSlaAck} />
                <TextInput accessibilityLabel="Resolution target hours" placeholder="Resolution hours (e.g. 72)" keyboardType="numeric" style={s.input} value={slaRes} onChangeText={setSlaRes} />
                <TextInput accessibilityLabel="Escalation hours" placeholder="Escalation hours (optional)" keyboardType="numeric" style={s.input} value={slaEsc} onChangeText={setSlaEsc} />
              </View>
              <FilterChipGroup
                options={[{ label: 'Any severity', value: 'any' }, { label: 'Low', value: 'Low' }, { label: 'Medium', value: 'Medium' }, { label: 'High', value: 'High' }]}
                selectedValue={slaSeverity}
                onSelect={(val) => setSlaSeverity(val as any)}
              />
              <Button title={loading ? 'Saving…' : 'Save SLA policy'} disabled={loading} onPress={saveSla} />
            </Disclosure>
          </View>
        )}

        {tab === 'audit' && (
          <View style={s.panel}>
            <AdminAuditPanel />
          </View>
        )}

        {tab === 'notifications' && (
          <View style={s.stack}>
            <View style={s.metrics}>
              {['Pending', 'Processing', 'Retry Scheduled', 'Sent', 'Failed', 'Skipped'].map(status => (
                <View key={status} style={s.metricCard}>
                  <Text style={s.metricVal}>{notifSummary[status] || 0}</Text>
                  <Text style={s.meta}>{status}</Text>
                </View>
              ))}
            </View>
            <FilterChipGroup
              options={[
                { label: 'All', value: 'all' }, { label: 'Failed', value: 'Failed' },
                { label: 'Retry Scheduled', value: 'Retry Scheduled' }, { label: 'Pending', value: 'Pending' },
                { label: 'Sent', value: 'Sent' }, { label: 'Skipped', value: 'Skipped' },
              ]}
              selectedValue={notifFilter}
              onSelect={setNotifFilter}
            />
            <View style={s.panel}>
              <Text accessibilityRole="header" style={PAGE.heading}>Recent delivery attempts</Text>
              {notifRecords.length === 0 ? (
                <Text style={PAGE.body}>No delivery records match this filter.</Text>
              ) : notifRecords.map(rec => (
                <View key={rec._id} style={s.rowCard}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={s.rowTop}>
                      <Text style={s.rowTitle}>{rec.channel.toUpperCase()}</Text>
                      <Badge label={rec.status} variant={rec.status === 'Sent' ? 'success' : rec.status === 'Failed' ? 'destructive' : 'secondary'} />
                    </View>
                    <Text style={s.meta}>Attempts: {rec.attempts}{rec.errorCode ? ` · Code: ${rec.errorCode}` : ''}</Text>
                    <Text style={s.meta}>{new Date(rec.createdAt).toLocaleString()}</Text>
                  </View>
                  {['Failed', 'Retry Scheduled'].includes(rec.status) && rec.errorCode !== 'delivery_outcome_unknown_manual_review' && (
                    <Button title="Retry" variant="outline" size="sm" disabled={loading} onPress={() => retryDelivery(rec)} />
                  )}
                </View>
              ))}
            </View>
          </View>
        )}

        {tab === 'health' && (
          <View style={s.stack}>
            {!health ? (
              <View style={s.panel}><Text style={PAGE.body}>Loading service health…</Text></View>
            ) : (
              <>
                <View style={s.metrics}>
                  <View style={s.metricCard}>
                    <Ionicons name="server-outline" size={20} color={COLORS.textSecondary} />
                    <Text style={s.rowTitle}>Backend API</Text>
                    <Badge label={health.backend.status.toUpperCase()} variant={statusTone(health.backend.status)} />
                    <Text style={s.meta}>Uptime {health.backend.uptimeSeconds}s · {health.backend.memoryRssMb} MB</Text>
                  </View>
                  <View style={s.metricCard}>
                    <Ionicons name="albums-outline" size={20} color={COLORS.textSecondary} />
                    <Text style={s.rowTitle}>Database</Text>
                    <Badge label={health.database.status.toUpperCase()} variant={statusTone(health.database.status)} />
                    <Text style={s.meta}>{health.database.latencyMs != null ? `${health.database.latencyMs} ms ping` : 'Unreachable'}</Text>
                  </View>
                  <View style={s.metricCard}>
                    <Ionicons name="scan-outline" size={20} color={COLORS.textSecondary} />
                    <Text style={s.rowTitle}>AI Detection</Text>
                    <Badge label={health.aiService.status.toUpperCase()} variant={statusTone(health.aiService.status)} />
                    <Text style={s.meta}>{health.aiService.loadedModelCount} models loaded</Text>
                  </View>
                  <View style={s.metricCard}>
                    <Ionicons name="cloud-outline" size={20} color={COLORS.textSecondary} />
                    <Text style={s.rowTitle}>Image Storage</Text>
                    <Badge label={health.storage.status.toUpperCase()} variant={statusTone(health.storage.status)} />
                    <Text style={s.meta}>Mode: {health.storage.mode}</Text>
                  </View>
                </View>

                <View style={s.panel}>
                  <Text accessibilityRole="header" style={PAGE.heading}>Providers & worker</Text>
                  <Text style={PAGE.body}>Email SMTP configured: {health.notifications.emailConfigured ? 'Yes' : 'No'}</Text>
                  <Text style={PAGE.body}>SMS provider configured: {health.notifications.smsConfigured ? 'Yes' : 'No'}</Text>
                  <Text style={PAGE.body}>External chat provider configured: {health.chatProviderConfigured ? 'Yes' : 'No (built-in guide active)'}</Text>
                  <Text style={PAGE.body}>Delivery worker enabled: {health.notifications.workerEnabled ? 'Yes' : 'No'}</Text>
                  <Text style={PAGE.body}>Failed deliveries: {health.notifications.failedDeliveries} · Pending/retry: {health.notifications.pendingDeliveries}</Text>
                  <Text style={s.meta}>Last checked: {new Date(health.checkedAt).toLocaleString()}</Text>
                </View>

                {!!health.aiService.models?.length && (
                  <View style={s.panel}>
                    <Text accessibilityRole="header" style={PAGE.heading}>AI detection models</Text>
                    {health.aiService.models.map(m => (
                      <View key={m.id} style={s.rowCard}>
                        <Text style={s.rowTitle}>{m.id}</Text>
                        <Badge label={m.state.toUpperCase()} variant={m.state === 'ready' ? 'success' : 'outline'} />
                      </View>
                    ))}
                  </View>
                )}

                {chatMetrics && (
                  <View style={s.panel}>
                    <Text accessibilityRole="header" style={PAGE.heading}>Chatbot observability (aggregate only)</Text>
                    <Text style={PAGE.body}>Requests: {chatMetrics.summary.totalRequests} · Success: {chatMetrics.summary.successful} · Failed: {chatMetrics.summary.failed} · Avg latency: {chatMetrics.summary.avgLatencyMs} ms</Text>
                    <Text style={PAGE.body}>Total tokens: {chatMetrics.summary.totalTokens} · Tool failures: {chatMetrics.summary.toolFailures} · Feedback: {chatMetrics.feedback.up} 👍 / {chatMetrics.feedback.down} 👎</Text>
                    {!!chatMetrics.toolUsage.length && (
                      <Text style={s.meta}>Top tools: {chatMetrics.toolUsage.map(t => `${t.tool} (${t.count})`).join(', ')}</Text>
                    )}
                  </View>
                )}

                {!!integrations.length && (
                  <View style={s.panel}>
                    <Text accessibilityRole="header" style={PAGE.heading}>Integration registry (no secrets shown)</Text>
                    {integrations.map(item => (
                      <View key={item.id} style={s.rowCard}>
                        <View style={{ flex: 1, minWidth: 180, gap: 2 }}>
                          <Text style={s.rowTitle}>{item.provider}</Text>
                          <Text style={s.meta}>{item.feature}</Text>
                          {!!item.notes && <Text style={s.meta}>{item.notes}</Text>}
                        </View>
                        <Badge label={item.healthStatus.toUpperCase()} variant={item.healthStatus === 'ok' ? 'success' : item.healthStatus === 'not_configured' ? 'outline' : 'warning'} />
                      </View>
                    ))}
                  </View>
                )}
              </>
            )}
          </View>
        )}

        {tab === 'data' && (
          <View style={s.stack}>
            <View style={s.panel}>
              <View style={PAGE.header}>
                <View style={{ flex: 1 }}>
                  <Text accessibilityRole="header" style={PAGE.heading}>Data exports</Text>
                  <Text style={PAGE.body}>Download all complaint records as a formula-safe, Power BI-compatible CSV. Citizen passwords, tokens and internal notes are excluded.</Text>
                </View>
                <Button title={loading ? 'Preparing…' : 'Export CSV'} disabled={loading} onPress={exportCsv} />
              </View>
            </View>
            {retention && (
              <View style={s.panel}>
                <Text accessibilityRole="header" style={PAGE.heading}>Retention & archival overview</Text>
                <Text style={PAGE.body}>Account deletion requests: {retention.deletionRequestedAccounts}</Text>
                <Text style={PAGE.body}>Anonymized accounts: {retention.anonymizedAccounts}</Text>
                <Text style={PAGE.body}>Resolved complaints older than 180 days: {retention.resolvedOlder180d}</Text>
                <Text style={PAGE.body}>Resolved complaints older than 365 days: {retention.resolvedOlder365d}</Text>
                <Text style={PAGE.body}>Central audit records: {retention.totalAuditEvents} · Delivery logs: {retention.totalDeliveryLogs}</Text>
                <Text style={s.meta}>{retention.policyNote}</Text>
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const s = StyleSheet.create({
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 16 },
  eyebrow: { color: COLORS.primary, fontSize: 11, fontWeight: '700', letterSpacing: 1, marginBottom: 6 },
  stack: { gap: 16 },
  panel: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: 12, padding: 18, gap: 12 },
  formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  input: { minHeight: 44, minWidth: 180, flexGrow: 1, borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, paddingHorizontal: 12, color: COLORS.textPrimary, backgroundColor: COLORS.surface },
  chipWrap: { gap: 6 },
  rowCard: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 12, borderTopWidth: 1, borderTopColor: COLORS.borderLight },
  rowTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  rowTitle: { fontSize: 14, fontWeight: '700', color: COLORS.textPrimary },
  rowActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  meta: { fontSize: 12, color: COLORS.textMuted },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  metricCard: { flex: 1, minWidth: 135, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: 12, padding: 14, gap: 6 },
  metricVal: { fontSize: 24, fontWeight: '700', color: COLORS.textPrimary },
  errorBox: { padding: 12, backgroundColor: COLORS.errorLight, color: COLORS.errorDark, borderRadius: 8, fontSize: 13 },
  infoBox: { padding: 12, backgroundColor: COLORS.infoLight, color: COLORS.textPrimary, borderRadius: 8, fontSize: 13 },
});
