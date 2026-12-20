export interface KnowledgeArticle {
  id: string;
  title: string;
  topics: string[];
  content: string;
  source: string;
  lastVerified: string;
}

/** Curated, verified CivicTrack AI knowledge base. Contains NO fabricated official phone numbers or deadlines. */
export const CIVIC_KNOWLEDGE_BASE: KnowledgeArticle[] = [
  {
    id: 'reporting-workflow',
    title: 'How to Report a Civic Issue (5 Steps)',
    topics: ['report', 'pothole', 'garbage', 'submit', 'how', 'complaint', 'raise', 'பள்ளம்', 'புகார்', 'எப்படி', 'pallam', 'pugar', 'eppadi', 'road', 'hole', 'crack'],
    content:
      'Open Report Issue from the dashboard or navigation menu. Follow 5 steps: (1) Capture or upload a clear photo (JPEG, PNG, or WEBP, max 10 MB). (2) Review AI detection results, bounding boxes, and experimental severity; select a category manually if AI is unavailable. (3) Review or edit the suggested complaint description (at least 5 characters). (4) Capture GPS coordinates or set the pin manually on the map. (5) Review everything—including any nearby duplicate suggestions—and click Submit Complaint.',
    source: 'CivicTrack AI application guide',
    lastVerified: '2026-12-20',
  },
  {
    id: 'photo-guidelines',
    title: 'Photo Upload Guidelines',
    topics: ['photo', 'image', 'camera', 'picture', 'upload', 'clear', 'blur', 'படம்', 'புகைப்படம்', 'padam'],
    content:
      'Take the photo in good lighting with the issue clearly centered and sharp. Keep a safe distance—never step into traffic or approach damaged electrical wiring. Supported formats are JPEG, PNG, and WEBP up to 10 MB. Detection confidence reflects model output only, not physical damage severity.',
    source: 'CivicTrack AI image policy',
    lastVerified: '2026-12-20',
  },
  {
    id: 'supported-categories',
    title: 'Supported Issue Categories & AI Models',
    topics: ['category', 'categories', 'support', 'streetlight', 'water', 'leak', 'drainage', 'tree', 'animal', 'garbage', 'வகை', 'தண்ணீர்', 'குப்பை', 'விளக்கு', 'thanni', 'kuppai'],
    content:
      'CivicTrack accepts potholes, road damage, garbage, garbage overflow, broken streetlights, drainage problems, water leakage, dead animals, fallen/broken trees, and Other (manual description). Automatic YOLO detection depends on which trained models are loaded on the server. When a category has no compatible trained model, you can still submit manually.',
    source: 'CivicTrack AI model registry',
    lastVerified: '2026-12-20',
  },
  {
    id: 'gps-location',
    title: 'GPS & Manual Location Selection',
    topics: ['gps', 'location', 'map', 'pin', 'address', 'coordinates', 'இடம்', 'idam'],
    content:
      'In Step 4 (Location), allow location access to capture your GPS coordinates automatically, or pick/adjust the pin manually on the OpenStreetMap map. Confirm the incident location accurately so routing and duplicate checks compare the right spot.',
    source: 'CivicTrack AI location workflow',
    lastVerified: '2026-12-20',
  },
  {
    id: 'lifecycle-statuses',
    title: 'Complaint Statuses & Lifecycle',
    topics: ['status', 'pending', 'progress', 'resolved', 'timeline', 'priority', 'severity', 'நிலை', 'nilai'],
    content:
      'Primary statuses are Pending (submitted, awaiting review), In Progress (active handling by the assigned department), and Resolved (verified completed by an authorized officer). Detailed stages on Complaint Details also show Verified, Assigned Department, Resolution Evidence Submitted, and Reopened when applicable. Severity is an experimental estimate separate from AI detection confidence; Priority is calculated from severity, category, and complaint age.',
    source: 'CivicTrack AI complaint state machine',
    lastVerified: '2026-12-20',
  },
  {
    id: 'feedback-reopening',
    title: 'Citizen Feedback & Reopening a Complaint',
    topics: ['feedback', 'rate', 'rating', 'reopen', 'again', 'not fixed', 'மீண்டும்', 'திற', 'reopen pannanum'],
    content:
      'After a complaint is marked Resolved, open it in My Complaints and scroll to Feedback & Reopening. You can rate the resolution (1–5 stars), mark whether the issue was actually fixed, add a comment, and optionally attach a supporting photo. If the issue persists, submit a Reopening Request with a reason (at least 10 characters). An authorized officer reviews the request and either reopens the complaint (returning it to In Progress while preserving previous resolution history) or declines with a note.',
    source: 'CivicTrack AI lifecycle policy',
    lastVerified: '2026-12-20',
  },
  {
    id: 'duplicates',
    title: 'How Duplicate Detection Works',
    topics: ['duplicate', 'similar', 'already reported', 'nearby', 'நகல்'],
    content:
      'Before submitting, CivicTrack checks nearby unresolved reports of the same category using GPS radius, lookback window, and visual image similarity (dHash/RGB). Possible matches are suggestions only—you can still submit if yours is a separate issue. Only an authorized officer can confirm and link a duplicate while keeping both records intact.',
    source: 'CivicTrack AI duplicate policy',
    lastVerified: '2026-12-20',
  },
  {
    id: 'privacy-data',
    title: 'Privacy, Notifications & Data Export',
    topics: ['privacy', 'export', 'data', 'delete', 'account', 'notification', 'email', 'sms', 'தனியுரிமை'],
    content:
      'Citizens can only view their own complaints. In Profile & Settings you can manage email/SMS notification preferences (SMS requires a verified phone and explicit consent), export your personal data as JSON (excluding passwords, tokens, and internal staff notes), or submit an account deletion request (which deactivates access while preserving records required for audit).',
    source: 'CivicTrack AI privacy controls',
    lastVerified: '2026-12-20',
  },
  {
    id: 'escalation-boundaries',
    title: 'Escalation & Official Municipal Information',
    topics: ['escalate', 'escalation', 'helpline', 'phone', 'contact', 'sla', 'deadline', 'policy', 'தொடர்பு', 'எண்'],
    content:
      'CivicTrack does not invent official municipal helpline numbers, policy guarantees, or completion deadlines. Configured department routing rules reflect local administrator setup, and SLA targets apply only when configured by your administrator. Use Complaint Details and Reopening Requests to follow up on unresolved issues.',
    source: 'CivicTrack AI verified information policy',
    lastVerified: '2026-12-20',
  },
];

export function retrieveKnowledge(query: string, limit = 3): KnowledgeArticle[] {
  const normalized = query.toLowerCase();
  const tokens = normalized.split(/[\s,.;:!?'"()]+/).filter(t => t.length >= 2);
  return CIVIC_KNOWLEDGE_BASE
    .map(article => {
      let score = 0;
      for (const topic of article.topics) {
        if (normalized.includes(topic)) score += 3;
        else if (tokens.some(token => topic.includes(token) || token.includes(topic))) score += 1;
      }
      if (normalized.includes(article.title.toLowerCase())) score += 4;
      return { article, score };
    })
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(item => item.article);
}
