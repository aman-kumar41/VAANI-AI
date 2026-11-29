export const languages = [
  { id: 'en', code: 'EN', name: 'English', nativeName: 'English', flag: '🇬🇧' },
  { id: 'hi', code: 'HI', name: 'Hindi', nativeName: 'हिन्दी', flag: '🇮🇳' },
  { id: 'gu', code: 'GU', name: 'Gujarati', nativeName: 'ગુજરાતી', flag: '🇮🇳' },
];

export const greetings = {
  en: {
    hello: "Welcome back",
    sub: "Vaani AI is ready to listen, think, and assist you in Indic languages.",
    tagline: "Multilingual Indic Voice AI • Interactive Demo",
    startConv: "Start Conversation",
    stopConv: "Stop Conversation",
    reset: "Reset Voice Engine",
    statusReady: "Ready to listen (Demo)",
    statusListening: "Listening intently (Simulated)...",
    statusThinking: "Analyzing voice input (Simulated)...",
    statusSpeaking: "Speaking response (Simulated)...",
    demoNote: "Interactive Demo: Voice synthesis & recognition simulated locally. No real microphone, AI backend, or telephony connected.",
  },
  hi: {
    hello: "नमस्ते",
    sub: "वाणी एआई आपकी सेवा में तैयार है — हिंदी, गुजराती और अंग्रेज़ी में संवाद करें।",
    tagline: "बहुभाषी भारतीय वॉइस एआई • इंटरएक्टिव डेमो",
    startConv: "बातचीत शुरू करें",
    stopConv: "संवाद समाप्त करें",
    reset: "सिस्टम रीसेट करें",
    statusReady: "बातचीत के लिए तैयार (डेमो)",
    statusListening: "आपकी आवाज़ सुनी जा रही है (सिम्युलेटेड)...",
    statusThinking: "विचार और विश्लेषण जारी है (सिम्युलेटेड)...",
    statusSpeaking: "उत्तर दिया जा रहा है (सिम्युलेटेड)...",
    demoNote: "इंटरएक्टिव डेमो: वाणी विश्लेषण स्थानीय रूप से सिम्युलेटेड है। वास्तविक माइक, एआई बैकएंड या टेलीफोनी कनेक्टेड नहीं है।",
  },
  gu: {
    hello: "નમસ્તે",
    sub: "વાણી એઆઈ આપની સેવામાં તૈયાર છે — ગુજરાતી, હિન્દી અને અંગ્રેજીમાં વાતચીત કરો.",
    tagline: "બહુભાષી ભારતીય વૉઇસ એઆઈ • ઇન્ટરેક્ટિવ ડેમો",
    startConv: "વાતચીત શરૂ કરો",
    stopConv: "સંવાદ બંધ કરો",
    reset: "સિસ્ટમ રીસેટ કરો",
    statusReady: "વાતચીત માટે તૈયાર (ડેમો)",
    statusListening: "આપનો અવાજ સાંભળી રહ્યા છીએ (સિમ્યુલેટેડ)...",
    statusThinking: "વિશ્લેષણ ચાલુ છે (સિમ્યુલેટેડ)...",
    statusSpeaking: "જવાબ આપી રહ્યા છીએ (સિમ્યુલેટેડ)...",
    demoNote: "ઇન્ટરેક્ટિવ ડેમો: વૉઇસ સિમ્યુલેશન સ્થાનિક રીતે કાર્યરત છે. કોઈ માઇક, એઆઈ બેકએન્ડ કે ટેલિફોની જોડાયેલ નથી.",
  }
};

export const sampleSimulations = {
  en: [
    {
      user: "Schedule a client briefing call for tomorrow at 3 PM and draft bullet points.",
      ai: "Sure Vikram! I've scheduled 'Client Briefing' for tomorrow at 3:00 PM and added reminder tags for agenda prep.",
      state: "speaking"
    },
    {
      user: "Summarize today's analytics overview and voice latency report.",
      ai: "Average response latency today was 210ms with 99.6% Indic transcription accuracy across 42 sessions.",
      state: "speaking"
    }
  ],
  hi: {
    user: "कल सुबह 10 बजे टीम मीटिंग का रिमाइंडर सेट करें और एजेंडा नोट करें।",
    ai: "बिल्कुल! मैंने कल सुबह 10:00 बजे 'टीम मीटिंग' का रिमाइंडर सेट कर दिया है और टास्क लिस्ट में एजेंडा जोड़ दिया है।",
    state: "speaking"
  },
  gu: {
    user: "આવતીકાલે સવારે 11 વાગ્યે પ્રોજેક્ટ રિવ્યુ મીટિંગ શેડ્યૂલ કરો.",
    ai: "ચોક્કસ! મેં આવતીકાલે સવારે 11:00 વાગ્યે 'પ્રોજેક્ટ રિવ્યુ' શિડ્યુલ કરી દીધી છે અને આપના ડેશબોર્ડમાં ઉમેરી દીધી છે.",
    state: "speaking"
  }
};

export const recentConversations = [
  {
    id: 'conv-1',
    title: 'Client Briefing & Project Milestone',
    titleHi: 'क्लाइंट ब्रीफिंग और प्रोजेक्ट माइलस्टोन',
    titleGu: 'ક્લાયન્ટ બ્રીફિંગ અને પ્રોજેક્ટ માઇલસ્ટોન',
    snippet: 'Scheduled briefing for tomorrow 3 PM and generated executive bullet points.',
    snippetHi: 'कल 3 बजे के लिए ब्रीफिंग निर्धारित की गई और मुख्य बिंदु तैयार किए गए।',
    snippetGu: 'આવતીકાલે બપોરે 3 વાગ્યે બ્રીફિંગ નક્કી કરવામાં આવી.',
    language: 'English',
    langCode: 'EN',
    duration: '2m 14s',
    timestamp: '12 mins ago',
    category: 'Productivity',
    sentiment: 'Positive',
  },
  {
    id: 'conv-2',
    title: 'वित्तीय तिमाही रिपोर्ट विश्लेषण',
    titleHi: 'वित्तीय तिमाही रिपोर्ट विश्लेषण',
    titleGu: 'નાણાકીય ત્રિમાસિક અહેવાલ વિશ્લેષણ',
    snippet: 'Q3 के राजस्व आंकड़ों का हिंदी में सारांश और तुलनात्मक चार्ट तैयार किया।',
    snippetHi: 'Q3 के राजस्व आंकड़ों का हिंदी में सारांश और तुलनात्मक चार्ट तैयार किया।',
    snippetGu: 'Q3 આવક ડેટાનો સારાંશ અને ચાર્ટ તૈયાર કરવામાં આવ્યા.',
    language: 'Hindi',
    langCode: 'HI',
    duration: '3m 48s',
    timestamp: '1 hour ago',
    category: 'Finance',
    sentiment: 'Actionable',
  },
  {
    id: 'conv-3',
    title: 'વેબસાઇટ લોન્ચ ચેકલિસ્ટ સમીક્ષા',
    titleHi: 'वेबसाइट लॉन्च चेकलिस्ट समीक्षा',
    titleGu: 'વેબસાઇટ લોન્ચ ચેકલિસ્ટ સમીક્ષા',
    snippet: 'ગુજરાતી વૉઇસ કમાન્ડ દ્વારા તમામ 8 લોન્ચ કાર્યોનું વેરિફિકેશન પૂર્ણ થયું.',
    snippetHi: 'गुजराती वॉयस कमांड के जरिए सभी 8 लॉन्च टास्क का सत्यापन पूरा हुआ।',
    snippetGu: 'ગુજરાતી વૉઇસ કમાન્ડ દ્વારા તમામ 8 લોન્ચ કાર્યોનું વેરિફિકેશન પૂર્ણ થયું.',
    language: 'Gujarati',
    langCode: 'GU',
    duration: '1m 32s',
    timestamp: '3 hours ago',
    category: 'Operations',
    sentiment: 'Success',
  },
  {
    id: 'conv-4',
    title: 'Customer Support Escalation Routing',
    titleHi: 'ग्राहक सहायता एस्केलेशन रूटिंग',
    titleGu: 'ગ્રાહક સપોર્ટ રૂટિંગ પ્રક્રિયા',
    snippet: 'Categorized priority tickets and dispatched automated WhatsApp notifications.',
    snippetHi: 'प्राथमिकता वाले टिकटों को वर्गीकृत किया और व्हाट्सएप अलर्ट भेजे।',
    snippetGu: 'પ્રાથમિકતા ટિકિટો વર્ગીકૃત કરી અને વ્હોટ્સએપ સૂચના મોકલી.',
    language: 'English',
    langCode: 'EN',
    duration: '4m 05s',
    timestamp: 'Yesterday',
    category: 'Support',
    sentiment: 'Resolved',
  }
];

export const taskItems = [
  {
    id: 'task-1',
    title: 'Review Q4 Indic Voice Dataset Training Logs',
    titleHi: 'Q4 इंडिक वॉयस डेटासेट ट्रेनिंग लॉग्स की समीक्षा करें',
    titleGu: 'Q4 ઇન્ડિક વૉઇસ તાલીમ લોગની સમીક્ષા કરો',
    category: 'AI Pipeline',
    priority: 'Urgent',
    due: 'Today, 5:30 PM',
    completed: false,
    source: 'Voice Command (English)'
  },
  {
    id: 'task-2',
    title: 'डिजिटल मार्केटिंग प्रेजेंटेशन स्लाइड्स तैयार करना',
    titleHi: 'डिजिटल मार्केटिंग प्रेजेंटेशन स्लाइड्स तैयार करना',
    titleGu: 'ડિજિટલ માર્કેટિંગ પ્રેઝન્ટેશન સ્લાઇડ્સ તૈયાર કરવી',
    category: 'Marketing',
    priority: 'High',
    due: 'Tomorrow, 11:00 AM',
    completed: false,
    source: 'Voice Command (Hindi)'
  },
  {
    id: 'task-3',
    title: 'નવા વેન્ડર એગ્રીમેન્ટનું વેરિફિકેશન અને સહી',
    titleHi: 'नए वेंडर एग्रीमेंट का सत्यापन और हस्ताक्षर',
    titleGu: 'નવા વેન્ડર એગ્રીમેન્ટનું વેરિફિકેશન અને સહી',
    category: 'Legal',
    priority: 'Medium',
    due: '29 Nov, 2:00 PM',
    completed: true,
    source: 'Voice Command (Gujarati)'
  },
  {
    id: 'task-4',
    title: 'Calibrate Acoustic Noise Cancellation Profile',
    titleHi: 'ध्वनि शोर रद्दीकरण प्रोफ़ाइल को कैलिब्रेट करें',
    titleGu: 'અવાજ રદ્દીકરણ પ્રોફાઇલનું કેલિબ્રેશન',
    category: 'Audio Engine',
    priority: 'Low',
    due: '30 Nov, 4:00 PM',
    completed: false,
    source: 'System Trigger'
  }
];

export const usageMetrics = {
  voiceMinutes: {
    used: 842,
    total: 1200,
    percentage: 70,
    unit: 'minutes'
  },
  languagesDistribution: [
    { name: 'Hindi (हिन्दी)', percentage: 46, color: '#8B5CF6' },
    { name: 'English', percentage: 34, color: '#3B82F6' },
    { name: 'Gujarati (ગુજરાતી)', percentage: 20, color: '#06B6D4' }
  ],
  performance: {
    avgLatency: '210ms',
    accuracy: '99.6%',
    uptime: '99.98%',
    activeSessions: 3
  },
  weeklyUsage: [
    { day: 'Mon', mins: 95 },
    { day: 'Tue', mins: 140 },
    { day: 'Wed', mins: 120 },
    { day: 'Thu', mins: 185 },
    { day: 'Fri', mins: 160 },
    { day: 'Sat', mins: 80 },
    { day: 'Sun', mins: 62 }
  ]
};

export const voiceProfiles = [
  { id: 'aarav', name: 'Aarav (आरव)', language: 'Hindi & English', tone: 'Professional & Warm', accent: 'Delhi/Neutral' },
  { id: 'priya', name: 'Priya (प्रिया)', language: 'Multilingual (HI/GU/EN)', tone: 'Clear & Empathetic', accent: 'Pan-Indian' },
  { id: 'dev', name: 'Dev (દેવ)', language: 'Gujarati & English', tone: 'Energetic & Crisp', accent: 'Ahmedabad' },
  { id: 'sarah', name: 'Sarah', language: 'Global English', tone: 'Corporate & Direct', accent: 'International' },
];
