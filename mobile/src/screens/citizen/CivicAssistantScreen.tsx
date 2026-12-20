import React, { useCallback, useRef, useState } from 'react';
import {
  View,
  Text,
  Image,
  TextInput,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { chatApi, Conversation } from '../../api/chatApi';
import { COLORS } from '../../theme/colors';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { Button } from '../../components/ui/Button';
import { CIVIC_PHOTOS } from '../../components/CivicVisuals';

const SUGGESTED_PROMPTS = [
  'How do I report a pothole?',
  'Check my complaint status',
  'Which department handles garbage complaints?',
  'How can I reopen a complaint?',
  'How do I upload a complaint photo?',
];

const formatTime = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
};

const sourceLabel = (source: string) => {
  if (source === 'application') return 'Verified complaint data';
  if (source === 'provider-tool' || source === 'provider-guided') return 'CivicTrack AI · Verified data';
  return 'Built-in civic guide';
};

export const CivicAssistantScreen = ({ navigation }: any) => {
  const { isDesktop } = useBreakpoint();
  const [conversation, setConversation] = useState<Conversation>({ messages: [] });
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [failedMessage, setFailedMessage] = useState('');
  const [ratedMap, setRatedMap] = useState<Record<string, 'up' | 'down'>>({});
  const scroll = useRef<ScrollView>(null);
  const inFlight = useRef(false);

  const load = async () => {
    try {
      setLoading(true);
      setError('');
      setConversation(await chatApi.getConversation());
    } catch (e: any) {
      setError(e.message || 'Conversation could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(useCallback(() => { void load(); }, []));

  const send = async (text = input) => {
    if (!text.trim() || inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setError('');
    setFailedMessage('');
    try {
      const result = await chatApi.send(text.trim(), conversation._id);
      setConversation(result.conversation);
      setNotice(result.notice);
      setInput('');
    } catch (e: any) {
      setError(e.message || 'Message could not be sent. Your text has been kept.');
      setFailedMessage(text);
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  const clearHistory = async () => {
    if (sending || loading) return;
    try {
      setLoading(true);
      setError('');
      await chatApi.clearConversation();
      setConversation({ messages: [] });
      setNotice('');
      setRatedMap({});
    } catch (e: any) {
      setError(e.message || 'Could not clear conversation.');
    } finally {
      setLoading(false);
    }
  };

  const rateReply = async (telemetryId: string, rating: 'up' | 'down') => {
    setRatedMap(prev => ({ ...prev, [telemetryId]: rating }));
    try { await chatApi.submitFeedback(telemetryId, rating); } catch { /* non-blocking */ }
  };

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" style={styles.title}>CivicTrack Assistant</Text>
          <Text style={styles.subtitle}>Reporting guidance, FAQs, and verified complaint lookup</Text>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Close assistant"
          style={styles.exit}
          onPress={() => navigation.navigate('CitizenDashboard')}
        >
          <Ionicons name="close-outline" size={24} color={COLORS.textPrimary} />
        </TouchableOpacity>
      </View>

      <View style={[styles.workspace, isDesktop && { flexDirection: 'row' }]}>
        {isDesktop && (
          <View style={styles.guide}>
            <Image source={CIVIC_PHOTOS.bridge} accessible={false} style={{ width: '100%', height: 140, borderRadius: 12 }} resizeMode="cover" />
            <Text style={styles.guideTitle}>{'Hello! I’m\nCivicTrack Assistant.'}</Text>
            <Text style={styles.guideText}>
              I can help you report civic issues, track your own complaints, explain statuses, and look up configured department routing. Ask in English, Tamil, or Tanglish.
            </Text>
            <Button title="Report an issue" onPress={() => navigation.navigate('ReportIssue')} />
            <Button title="Open My Complaints" variant="outline" onPress={() => navigation.navigate('ComplaintHistory')} />
            <Text style={styles.disclaimer}>
              Read-only assistance. Complaints are only submitted after your explicit review in Report Issue.
            </Text>
          </View>
        )}

        <KeyboardAvoidingView style={styles.conversation} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            ref={scroll}
            contentContainerStyle={styles.messages}
            onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
            keyboardShouldPersistTaps="handled"
          >
            {loading ? (
              <ActivityIndicator accessibilityLabel="Loading conversation" color={COLORS.primary} />
            ) : (
              <>
                {!conversation.messages.length && (
                  <View style={styles.empty}>
                    <View style={styles.guideIcon}>
                      <Ionicons name="chatbubbles-outline" size={28} color={COLORS.primary} />
                    </View>
                    <Text style={styles.emptyTitle}>How can I help you today?</Text>
                    <Text style={styles.guideText}>
                      Hello! I’m CivicTrack Assistant. I can help you report civic issues, track your complaints, and understand the complaint resolution process.
                    </Text>
                    <View style={styles.promptsWrap}>
                      {SUGGESTED_PROMPTS.map(prompt => (
                        <Button
                          key={prompt}
                          title={prompt}
                          variant="outline"
                          size="sm"
                          onPress={() => send(prompt)}
                          disabled={sending}
                        />
                      ))}
                    </View>
                  </View>
                )}

                {conversation.messages.map((message, index) => (
                  <View
                    key={`${message.createdAt}-${index}`}
                    style={[styles.message, message.role === 'user' ? styles.userMessage : styles.assistantMessage]}
                  >
                    <View style={styles.metaRow}>
                      <Text style={styles.sender}>
                        {message.role === 'user' ? 'You' : sourceLabel(message.source)}
                      </Text>
                      <Text style={styles.timeText}>{formatTime(message.createdAt)}</Text>
                    </View>
                    <Text selectable style={styles.messageText}>{message.content}</Text>
                    {message.role === 'assistant' && !!message.toolsUsed?.length && (
                      <Text style={styles.toolsText}>Checked: {message.toolsUsed.join(', ')}</Text>
                    )}
                    {message.role === 'assistant' && !!message.telemetryId && (
                      <View style={styles.feedbackRow}>
                        <TouchableOpacity
                          accessibilityRole="button"
                          accessibilityLabel="Helpful response"
                          onPress={() => rateReply(message.telemetryId!, 'up')}
                          style={styles.feedbackBtn}
                        >
                          <Ionicons
                            name={ratedMap[message.telemetryId] === 'up' ? 'thumbs-up' : 'thumbs-up-outline'}
                            size={15}
                            color={ratedMap[message.telemetryId] === 'up' ? COLORS.resolvedDark : COLORS.textMuted}
                          />
                        </TouchableOpacity>
                        <TouchableOpacity
                          accessibilityRole="button"
                          accessibilityLabel="Unhelpful response"
                          onPress={() => rateReply(message.telemetryId!, 'down')}
                          style={styles.feedbackBtn}
                        >
                          <Ionicons
                            name={ratedMap[message.telemetryId] === 'down' ? 'thumbs-down' : 'thumbs-down-outline'}
                            size={15}
                            color={ratedMap[message.telemetryId] === 'down' ? COLORS.error : COLORS.textMuted}
                          />
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                ))}
              </>
            )}

            {sending && (
              <View accessibilityLiveRegion="polite" style={styles.pending}>
                <ActivityIndicator size="small" color={COLORS.primary} />
                <Text style={styles.subtitle}>CivicTrack Assistant is thinking…</Text>
              </View>
            )}
          </ScrollView>

          {!!notice && <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
          {!!error && (
            <View accessibilityRole="alert" style={styles.error}>
              <Text style={styles.errorText}>{error}</Text>
              <Button title="Retry" variant="outline" size="sm" onPress={() => failedMessage ? send(failedMessage) : load()} disabled={sending} />
            </View>
          )}

          <View style={styles.composer}>
            <TextInput
              accessibilityLabel="Message to CivicTrack Assistant"
              placeholder="Ask in English, Tamil, or include your CIV ID…"
              placeholderTextColor={COLORS.textMuted}
              value={input}
              onChangeText={setInput}
              multiline
              maxLength={2000}
              style={styles.input}
              editable={!sending && !loading}
              onSubmitEditing={() => { if (Platform.OS === 'web') void send(); }}
            />
            <Button
              accessibilityLabel="Send message"
              title="Send"
              onPress={() => send()}
              loading={sending}
              disabled={loading || !input.trim()}
            />
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>Only your complaints. Explicit confirmation required to submit reports.</Text>
            <Button
              title="Clear chat"
              variant="ghost"
              size="sm"
              disabled={sending || loading || !conversation.messages.length}
              onPress={clearHistory}
            />
          </View>
        </KeyboardAvoidingView>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  header: { padding: 16, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.surface, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight },
  title: { fontSize: 20, color: COLORS.textPrimary, fontWeight: '700', letterSpacing: -0.3 },
  subtitle: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
  exit: { height: 40, width: 40, borderRadius: 8, backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.borderLight, justifyContent: 'center', alignItems: 'center' },
  workspace: { flex: 1, padding: 16, gap: 20, minHeight: 0 },
  guide: { width: 280, padding: 8, gap: 14 },
  guideIcon: { height: 52, width: 52, borderRadius: 12, backgroundColor: COLORS.primaryLight, borderWidth: 1, borderColor: COLORS.borderMaroon, justifyContent: 'center', alignItems: 'center' },
  guideTitle: { fontSize: 22, fontWeight: '700', color: COLORS.textPrimary, lineHeight: 29, letterSpacing: -0.4 },
  guideText: { fontSize: 13, lineHeight: 20, color: COLORS.textSecondary },
  disclaimer: { fontSize: 11, lineHeight: 16, color: COLORS.textMuted },
  conversation: { flex: 1, minHeight: 0, minWidth: 0, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: 12, overflow: 'hidden' },
  messages: { flexGrow: 1, padding: 16, gap: 12 },
  empty: { gap: 12, maxWidth: 520, width: '100%', alignSelf: 'center', paddingVertical: 16 },
  emptyTitle: { fontSize: 20, color: COLORS.textPrimary, fontWeight: '700' },
  promptsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  message: { maxWidth: '90%', padding: 14, borderRadius: 12, gap: 6, borderWidth: 1 },
  userMessage: { alignSelf: 'flex-end', backgroundColor: COLORS.primaryLight, borderColor: COLORS.borderMaroon },
  assistantMessage: { alignSelf: 'flex-start', backgroundColor: COLORS.background, borderColor: COLORS.borderLight },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  sender: { fontSize: 11, color: COLORS.primaryDark, fontWeight: '700' },
  timeText: { fontSize: 10, color: COLORS.textMuted },
  messageText: { fontSize: 14, lineHeight: 21, color: COLORS.textPrimary },
  toolsText: { fontSize: 10, color: COLORS.textMuted },
  feedbackRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  feedbackBtn: { minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  pending: { flexDirection: 'row', gap: 8, alignItems: 'center', paddingVertical: 4 },
  notice: { fontSize: 11, lineHeight: 16, paddingHorizontal: 14, paddingVertical: 8, color: COLORS.textSecondary, backgroundColor: COLORS.infoLight, borderTopWidth: 1, borderTopColor: COLORS.borderLight },
  composer: { padding: 12, borderTopWidth: 1, borderTopColor: COLORS.borderLight, flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  input: { flex: 1, minWidth: 0, minHeight: 44, maxHeight: 120, borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: COLORS.textPrimary, backgroundColor: COLORS.surface },
  footer: { paddingHorizontal: 14, paddingBottom: 8, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  footerText: { color: COLORS.textMuted, fontSize: 11 },
  error: { padding: 12, gap: 8, backgroundColor: COLORS.errorLight },
  errorText: { color: COLORS.errorDark, fontSize: 13, lineHeight: 19 },
});
