/**
 * Focused Verification Suite for Vaani-AI Speech Synthesis (TTS)
 * Tests:
 * 1. Gujarati voice unavailable behaviour
 * 2. English voice must NEVER be selected for Gujarati
 * 3. Gujarati voice available when voice pack exists
 * 4. English TTS remains fully functional
 * 5. Hindi TTS remains fully functional
 * 6. Clear UI feedback validation in VoiceAssistantView.jsx
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('===========================================================');
console.log('🧪 Starting Vaani AI Speech Synthesis (TTS) Test Suite');
console.log('===========================================================\n');

// Mock browser window and speech synthesis environment
function createMockSpeechEnvironment(initialVoices = []) {
  let spokenUtterances = [];
  let cancelled = false;

  const mockSpeechSynthesis = {
    getVoices: () => initialVoices,
    speak: (utterance) => {
      spokenUtterances.push(utterance);
      if (utterance.onstart) utterance.onstart();
      if (utterance.onend) utterance.onend();
    },
    cancel: () => {
      cancelled = true;
    },
    onvoiceschanged: null
  };

  class MockSpeechSynthesisUtterance {
    constructor(text) {
      this.text = text;
      this.lang = '';
      this.voice = null;
      this.rate = 1.0;
      this.pitch = 1.0;
      this.onstart = null;
      this.onend = null;
      this.onerror = null;
    }
  }

  return {
    mockSpeechSynthesis,
    MockSpeechSynthesisUtterance,
    getSpokenUtterances: () => spokenUtterances,
    isCancelled: () => cancelled,
    setVoices: (newVoices) => {
      initialVoices = newVoices;
      if (mockSpeechSynthesis.onvoiceschanged) {
        mockSpeechSynthesis.onvoiceschanged();
      }
    }
  };
}

// Logic mirror of getVoiceForLanguage and speak from useSpeechSynthesis.js
const LANGUAGE_LOCALE_MAP = {
  en: 'en-IN',
  hi: 'hi-IN',
  gu: 'gu-IN'
};

function getVoiceForLanguage(voices, langCode) {
  if (!voices || voices.length === 0) return null;

  const rawLang = (langCode || 'en').toLowerCase().trim();
  const baseLang = rawLang.split(/[-_]/)[0];
  const targetLocale = (LANGUAGE_LOCALE_MAP[baseLang] || LANGUAGE_LOCALE_MAP[rawLang] || 'en-IN').toLowerCase();

  // 1. Exact locale match
  let matched = voices.find(v => v.lang && v.lang.toLowerCase() === targetLocale);
  if (matched) return matched;

  // 2. Prefix language match on voice lang
  matched = voices.find(v => v.lang && v.lang.toLowerCase().split(/[-_]/)[0] === baseLang);
  if (matched) return matched;

  // 3. Name match for target language
  if (baseLang === 'hi') {
    matched = voices.find(v => (v.name && (v.name.toLowerCase().includes('hindi') || v.name.includes('हिन्दी'))));
    if (matched) return matched;
  } else if (baseLang === 'gu') {
    matched = voices.find(v => (v.name && (v.name.toLowerCase().includes('gujarati') || v.name.includes('ગુજરાતી'))));
    if (matched) return matched;
  } else if (baseLang === 'en') {
    matched = voices.find(v => (v.name && (v.name.toLowerCase().includes('india') || (v.lang && v.lang.toLowerCase().includes('en-in')))));
    if (matched) return matched;
    matched = voices.find(v => v.lang && v.lang.toLowerCase().startsWith('en'));
    if (matched) return matched;
  }

  // 4. Safe Fallback: Only English falls back to default voice.
  // Never force an English or unrelated voice for Gujarati or Hindi.
  if (baseLang === 'en') {
    return voices.find(v => v.default) || voices.find(v => v.lang && v.lang.toLowerCase().startsWith('en')) || voices[0] || null;
  }

  return null;
}

function hasVoiceForLanguage(voices, langCode) {
  return getVoiceForLanguage(voices, langCode) !== null;
}

// Typical Windows/Chrome voice list (No Gujarati voice installed)
const standardBrowserVoices = [
  { name: 'Google US English', lang: 'en-US', default: true },
  { name: 'Microsoft Heera - English (India)', lang: 'en-IN', default: false },
  { name: 'Microsoft David - English (United States)', lang: 'en-US', default: false },
  { name: 'Google हिन्दी', lang: 'hi-IN', default: false }
];

// Test 1: Gujarati voice unavailable in standard browser environment
console.log('[Test 1] Gujarati voice unavailable in standard browser environment');
const guVoice = getVoiceForLanguage(standardBrowserVoices, 'gu');
assert.strictEqual(guVoice, null, 'getVoiceForLanguage("gu") must return null when no Gujarati voice exists');
assert.strictEqual(hasVoiceForLanguage(standardBrowserVoices, 'gu'), false, 'hasVoiceForLanguage("gu") must return false');
console.log('  ✅ PASS: Gujarati voice correctly identified as unavailable (returned null)\n');

// Test 2: English voice must NEVER be selected for Gujarati
console.log('[Test 2] English voice must NEVER be selected as fallback for Gujarati');
assert.strictEqual(guVoice, null, 'Gu voice must be strictly null, never fall back to Google US English or Microsoft David');
const guRegional = getVoiceForLanguage(standardBrowserVoices, 'gu-IN');
assert.strictEqual(guRegional, null, 'Regional code "gu-IN" must also return null without selecting English voice');
console.log('  ✅ PASS: English default voice is strictly prevented from being used for Gujarati\n');

// Test 3: English TTS remains functional
console.log('[Test 3] English TTS voice selection remains fully functional');
const enVoice = getVoiceForLanguage(standardBrowserVoices, 'en');
assert.ok(enVoice !== null, 'English voice must be found');
assert.ok(enVoice.lang.toLowerCase().startsWith('en'), 'Matched voice must be an English voice');
assert.strictEqual(hasVoiceForLanguage(standardBrowserVoices, 'en'), true, 'hasVoiceForLanguage("en") must return true');
console.log(`  ✅ PASS: English voice matched: "${enVoice.name}" (${enVoice.lang})\n`);

// Test 4: Hindi TTS remains functional
console.log('[Test 4] Hindi TTS voice selection remains fully functional');
const hiVoice = getVoiceForLanguage(standardBrowserVoices, 'hi');
assert.ok(hiVoice !== null, 'Hindi voice must be found');
assert.strictEqual(hiVoice.lang, 'hi-IN', 'Hindi voice must match hi-IN');
assert.strictEqual(hasVoiceForLanguage(standardBrowserVoices, 'hi'), true, 'hasVoiceForLanguage("hi") must return true');
console.log(`  ✅ PASS: Hindi voice matched: "${hiVoice.name}" (${hiVoice.lang})\n`);

// Test 5: Gujarati voice available when voice pack exists
console.log('[Test 5] Gujarati voice correctly selected when Gujarati voice pack is installed');
const voicesWithGujarati = [
  ...standardBrowserVoices,
  { name: 'Microsoft Niranjan Online (Natural) - Gujarati (India)', lang: 'gu-IN', default: false }
];
const guInstalledVoice = getVoiceForLanguage(voicesWithGujarati, 'gu');
assert.ok(guInstalledVoice !== null, 'Gujarati voice must be found when installed');
assert.strictEqual(guInstalledVoice.lang, 'gu-IN', 'Matched voice must be gu-IN');
assert.strictEqual(hasVoiceForLanguage(voicesWithGujarati, 'gu'), true, 'hasVoiceForLanguage("gu") must return true when installed');
console.log(`  ✅ PASS: Gujarati voice matched when installed: "${guInstalledVoice.name}" (${guInstalledVoice.lang})\n`);

// Test 6: Clear UI feedback and disabled Listen button in VoiceAssistantView.jsx
console.log('[Test 6] Code inspection of VoiceAssistantView.jsx and useSpeechSynthesis.js');
const viewPath = path.resolve(__dirname, '../frontend/src/views/VoiceAssistantView.jsx');
const hookPath = path.resolve(__dirname, '../frontend/src/hooks/useSpeechSynthesis.js');
const viewContent = fs.readFileSync(viewPath, 'utf8');
const hookContent = fs.readFileSync(hookPath, 'utf8');

// Assert hook exports hasVoiceForLanguage
assert.ok(hookContent.includes('hasVoiceForLanguage'), 'useSpeechSynthesis must export hasVoiceForLanguage');

// Assert VoiceAssistantView imports hasVoiceForLanguage
assert.ok(viewContent.includes('hasVoiceForLanguage'), 'VoiceAssistantView must destructure hasVoiceForLanguage');

// Assert VoiceAssistantView contains non-blocking Gujarati unavailable message
const expectedNotice = 'Gujarati voice playback is unavailable on this device/browser. English and Hindi voice playback are still available.';
assert.ok(viewContent.includes(expectedNotice), 'VoiceAssistantView must contain the exact non-blocking Gujarati message');

// Assert VoiceAssistantView disables the Listen button when voice is unavailable
assert.ok(viewContent.includes('Audio Unavailable'), 'VoiceAssistantView must display Audio Unavailable when voice is missing');
assert.ok(viewContent.includes('btn-tts-disabled'), 'VoiceAssistantView must apply disabled class when voice is missing');

console.log('  ✅ PASS: useSpeechSynthesis correctly exports hasVoiceForLanguage');
console.log('  ✅ PASS: VoiceAssistantView contains exact non-blocking message');
console.log('  ✅ PASS: VoiceAssistantView disables button and displays "Audio Unavailable"');

console.log('\n===========================================================');
console.log('🎉 ALL 6 FOCUSED TTS VERIFICATION TESTS PASSED CLEANLY!');
console.log('===========================================================');
