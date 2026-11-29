const twilio = require('twilio');

/**
 * Supported Twilio Voice & Speech Configurations for Indic Languages
 */
const VOICE_CONFIG = {
  en: {
    locale: 'en-IN',
    voice: 'Google.en-IN-Standard-A',
    gatherLang: 'en-IN'
  },
  hi: {
    locale: 'hi-IN',
    voice: 'Google.hi-IN-Standard-A',
    gatherLang: 'hi-IN'
  },
  gu: {
    locale: 'gu-IN',
    voice: 'Google.gu-IN-Standard-A',
    gatherLang: 'gu-IN'
  }
};

const PROMPTS = {
  welcome: {
    en: 'Welcome to Vaani AI. Press 1 or say English for English.',
    hi: 'हिंदी के लिए 2 दबाएं या हिंदी कहें।',
    gu: 'ગુજરાતી માટે 3 દબાવો અથવા ગુજરાતી કહો.'
  },
  languageSelected: {
    en: 'Language set to English. How can I help you today?',
    hi: 'भाषा हिंदी चुन ली गई है। आज मैं आपकी क्या सहायता कर सकता हूँ?',
    gu: 'ભાષા ગુજરાતી પસંદ થઈ ગઈ છે. આજે હું તમને કેવી રીતે મદદ કરી શકું?'
  },
  unrecognizedSelection: {
    en: 'I did not recognize that selection. Please press 1 for English, 2 for Hindi, or 3 for Gujarati.',
    hi: 'विकल्प पहचाना नहीं गया। कृपया अंग्रेज़ी के लिए 1, हिंदी के लिए 2, या गुजराती के लिए 3 दबाएं।',
    gu: 'વિકલ્પ ઓળખાયો નથી. કૃપા કરીને અંગ્રેજી માટે 1, હિન્દી માટે 2, અથવા ગુજરાતી માટે 3 દબાવો.'
  },
  silenceWarning: {
    en: 'Are you still there? Please tell me what you need, or say goodbye to end the call.',
    hi: 'क्या आप सुन रहे हैं? कृपया बताएं कि आपको क्या चाहिए, या कॉल समाप्त करने के लिए अलविदा कहें।',
    gu: 'શું તમે લાઇન પર છો? કૃપા કરીને જણાવો કે તમને શું જોઈએ છે, અથવા કૉલ સમાપ્ત કરવા આવજો કહો.'
  },
  silenceGoodbye: {
    en: 'Thank you for calling Vaani AI. Goodbye.',
    hi: 'वाणी एआई पर कॉल करने के लिए धन्यवाद। अलविदा।',
    gu: 'વાણી એઆઈ પર કૉલ કરવા બદલ આભાર. આવજો.'
  },
  goodbye: {
    en: 'Thank you for using Vaani AI. Have a great day! Goodbye.',
    hi: 'वाणी एआई का उपयोग करने के लिए धन्यवाद। आपका दिन शुभ हो! अलविदा।',
    gu: 'વાણી એઆઈનો ઉપયોગ કરવા બદલ આભાર. તમારો દિવસ શુભ રહે! આવજો.'
  },
  quotaLimit: {
    en: 'I am sorry, our daily AI processing quota has been exhausted. Please visit the web dashboard or call again tomorrow. Goodbye.',
    hi: 'माफ़ कीजिए, आज का दैनिक एआई कोटा समाप्त हो गया है। कृपया वेब डैशबोर्ड देखें या कल पुनः कॉल करें। अलविदा।',
    gu: 'માફ કરશો, આજનો દૈનિક એઆઈ ક્વોટા પૂર્ણ થઈ ગયો છે. કૃપા કરીને વેબ ડૅશબોર્ડ જુઓ અથવા આવતીકાલે ફરી કૉલ કરો. આવજો.'
  },
  unverifiedAccountPolicy: {
    en: 'For your security, accessing or managing private account tasks is not permitted over unverified phone calls. Please use the secure web dashboard to manage your tasks, or ask me general questions.',
    hi: 'आपकी सुरक्षा के लिए, असत्यापित फ़ोन कॉल पर व्यक्तिगत कार्य प्रबंधन की अनुमति नहीं है। कृपया कार्यों के लिए सुरक्षित वेब डैशबोर्ड का उपयोग करें, या सामान्य प्रश्न पूछें।',
    gu: 'તમારી સુરક્ષા માટે, અચકાસાયેલ ફોન કૉલ પર વ્યક્તિગત કાર્યોના સંચાલનની મંજૂરી નથી. કૃપા કરીને કાર્યો માટે સુરક્ષિત વેબ ડૅશબોર્ડનો ઉપયોગ કરો, અથવા સામાન્ય પ્રશ્નો પૂછો.'
  },
  confirmActionSuffix: {
    en: 'Please say yes to confirm, or no to cancel.',
    hi: 'पुष्टि करने के लिए हाँ कहें, या रद्द करने के लिए ना कहें।',
    gu: 'ખાતરી કરવા માટે હા કહો, અથવા રદ કરવા માટે ના કહો.'
  },
  actionCancelled: {
    en: 'The action has been cancelled. What else can I help you with?',
    hi: 'कार्रवाई रद्द कर दी गई है। मैं आपकी और क्या मदद कर सकता हूँ?',
    gu: 'ક્રિયા રદ કરવામાં આવી છે. હું તમને બીજું શું મદદ કરી શકું?'
  },
  enterPhoneNumber: {
    en: 'Please enter your 10-digit registered mobile number followed by the hash key.',
    hi: 'कृपया अपना 10 अंकों का पंजीकृत मोबाइल नंबर दर्ज करें और हैश दबाएं।',
    gu: 'કૃપા કરીને તમારો 10 અંકનો રજિસ્ટર્ડ મોબાઈલ નંબર દાખલ કરો અને હૅશ દબાવો.'
  },
  enterOtp: {
    en: 'We have sent a 6-digit verification code to your mobile number. Please enter the 6 digits on your phone keypad.',
    hi: 'हमने आपके मोबाइल नंबर पर 6 अंकों का सत्यापन कोड भेजा है। कृपया अपने फ़ोन कीपैड पर 6 अंक दर्ज करें।',
    gu: 'અમે તમારા મોબાઇલ નંબર પર 6 અંકનો વેરિફિકેશન કોડ મોકલ્યો છે. કૃપા કરીને તમારા ફોન કીપેડ પર 6 અંકો દાખલ કરો.'
  },
  verificationSuccess: {
    en: 'Your phone number has been verified successfully. Welcome! What task would you like help with today?',
    hi: 'आपका फ़ोन नंबर सफलतापूर्वक सत्यापित हो गया है। स्वागत है! आज आप किस कार्य में मदद चाहते हैं?',
    gu: 'તમારો ફોન નંબર સફળતાપૂર્વક ચકાસાયો છે. સ્વાગત છે! આજે તમે કયા કાર્યમાં મદદ મેળવવા માંગો છો?'
  },
  verificationFailed: {
    en: 'Verification failed. The code entered was invalid or expired. Please try again or visit the web dashboard.',
    hi: 'सत्यापन विफल रहा। दर्ज किया गया कोड अमान्य था या समाप्त हो चुका है। कृपया पुनः प्रयास करें या वेब डैशबोर्ड देखें।',
    gu: 'ચકાસણી નિષ્ફળ ગઈ. દાખલ કરેલો કોડ અમાન્ય હતો અથવા સમય પૂરો થઈ ગયો છે. કૃપા કરીને ફરીથી પ્રયાસ કરો અથવા વેબ ડૅશબોર્ડ જુઓ.'
  },
  unregisteredPhone: {
    en: 'No registered account was found for that phone number. For security, please register on the web dashboard first.',
    hi: 'उस फ़ोन नंबर के लिए कोई पंजीकृत खाता नहीं मिला। सुरक्षा के लिए, कृपया पहले वेब डैशबोर्ड पर पंजीकरण करें।',
    gu: 'તે ફોન નંબર માટે કોઈ નોંધાયેલ ખાતું મળ્યું નથી. સુરક્ષા માટે, કૃપા કરીને પહેલા વેબ ડૅશબોર્ડ પર નોંધણી કરો.'
  },
  verifyPromptOffer: {
    en: 'To access your personal tasks, say verify or press 9 to link your account. Or ask me a general question.',
    hi: 'अपने व्यक्तिगत कार्यों तक पहुँचने के लिए, अपने खाते को लिंक करने हेतु सत्यापित कहें या 9 दबाएं। अथवा सामान्य प्रश्न पूछें।',
    gu: 'તમારા વ્યક્તિગત કાર્યોને ઍક્સેસ કરવા માટે, તમારું ખાતું લિંક કરવા વેરિફાય કહો અથવા 9 દબાવો. અથવા સામાન્ય પ્રશ્ન પૂછો.'
  }
};

class TelephonyService {
  /**
   * Helper to append spoken text in appropriate voice
   */
  sayInVoice(twimlContainer, text, lang = 'en') {
    const cfg = VOICE_CONFIG[lang] || VOICE_CONFIG.en;
    twimlContainer.say({
      language: cfg.locale,
      voice: cfg.voice
    }, text);
  }

  /**
   * Initial Call Greeting & Multilingual Selection Prompt (TwiML)
   */
  buildLanguageSelectionResponse(baseUrl) {
    const response = new twilio.twiml.VoiceResponse();
    const actionUrl = `${baseUrl}/api/telephony/select-language`;

    const gather = response.gather({
      input: 'speech dtmf',
      numDigits: 1,
      timeout: 5,
      action: actionUrl,
      method: 'POST'
    });

    this.sayInVoice(gather, PROMPTS.welcome.en, 'en');
    this.sayInVoice(gather, PROMPTS.welcome.hi, 'hi');
    this.sayInVoice(gather, PROMPTS.welcome.gu, 'gu');

    // If caller provides no input at initial prompt:
    this.sayInVoice(response, PROMPTS.silenceGoodbye.en, 'en');
    response.hangup();

    return response.toString();
  }

  /**
   * Build Active AI Turn Gather Prompt
   */
  buildActiveTurnResponse({ language = 'en', spokenMessage, baseUrl }) {
    const response = new twilio.twiml.VoiceResponse();
    const cfg = VOICE_CONFIG[language] || VOICE_CONFIG.en;
    const actionUrl = `${baseUrl}/api/telephony/process-speech`;

    // Speak AI reply or prompt
    if (spokenMessage) {
      this.sayInVoice(response, spokenMessage, language);
    }

    // Gather caller's next spoken request
    response.gather({
      input: 'speech',
      language: cfg.gatherLang,
      speechTimeout: 'auto',
      timeout: 5,
      action: actionUrl,
      method: 'POST'
    });

    // Fallback if silent
    const fallbackUrl = `${baseUrl}/api/telephony/process-speech?silence=1`;
    response.redirect({ method: 'POST' }, fallbackUrl);

    return response.toString();
  }

  /**
   * Build Confirmation Prompt for Destructive or State-Changing Actions
   */
  buildConfirmationResponse({ language = 'en', previewMessage, baseUrl }) {
    const response = new twilio.twiml.VoiceResponse();
    const cfg = VOICE_CONFIG[language] || VOICE_CONFIG.en;
    const actionUrl = `${baseUrl}/api/telephony/confirm-action`;
    const suffix = PROMPTS.confirmActionSuffix[language] || PROMPTS.confirmActionSuffix.en;

    const fullPrompt = `${previewMessage} ${suffix}`;
    const gather = response.gather({
      input: 'speech dtmf',
      numDigits: 1,
      language: cfg.gatherLang,
      timeout: 6,
      action: actionUrl,
      method: 'POST'
    });

    this.sayInVoice(gather, fullPrompt, language);

    // Fallback if silent
    this.sayInVoice(response, PROMPTS.actionCancelled[language] || PROMPTS.actionCancelled.en, language);
    const returnUrl = `${baseUrl}/api/telephony/process-speech?silence=1`;
    response.redirect({ method: 'POST' }, returnUrl);

    return response.toString();
  }

  /**
   * Build Quota Exhaustion Response and Hangup
   */
  buildQuotaExhaustedResponse(language = 'en') {
    const response = new twilio.twiml.VoiceResponse();
    const msg = PROMPTS.quotaLimit[language] || PROMPTS.quotaLimit.en;
    this.sayInVoice(response, msg, language);
    response.hangup();
    return response.toString();
  }

  /**
   * Build Silence / Timeout Handling Response
   */
  buildSilenceResponse({ language = 'en', isFinal = false, baseUrl }) {
    const response = new twilio.twiml.VoiceResponse();
    if (isFinal) {
      const msg = PROMPTS.silenceGoodbye[language] || PROMPTS.silenceGoodbye.en;
      this.sayInVoice(response, msg, language);
      response.hangup();
    } else {
      const msg = PROMPTS.silenceWarning[language] || PROMPTS.silenceWarning.en;
      return this.buildActiveTurnResponse({ language, spokenMessage: msg, baseUrl });
    }
    return response.toString();
  }

  /**
   * Build Goodbye and Hangup Response
   */
  buildGoodbyeResponse(language = 'en') {
    const response = new twilio.twiml.VoiceResponse();
    const msg = PROMPTS.goodbye[language] || PROMPTS.goodbye.en;
    this.sayInVoice(response, msg, language);
    response.hangup();
    return response.toString();
  }

  /**
   * Build DTMF Gather for Registered Phone Number
   */
  buildEnterPhoneResponse(language = 'en', baseUrl) {
    const response = new twilio.twiml.VoiceResponse();
    const actionUrl = `${baseUrl}/api/telephony/verify/phone`;
    const promptMsg = PROMPTS.enterPhoneNumber[language] || PROMPTS.enterPhoneNumber.en;

    const gather = response.gather({
      input: 'dtmf',
      finishOnKey: '#',
      numDigits: 10,
      timeout: 8,
      action: actionUrl,
      method: 'POST'
    });

    this.sayInVoice(gather, promptMsg, language);

    // Fallback if silent / timeout
    const fallbackMsg = PROMPTS.verificationFailed[language] || PROMPTS.verificationFailed.en;
    this.sayInVoice(response, fallbackMsg, language);
    const returnUrl = `${baseUrl}/api/telephony/process-speech?silence=1`;
    response.redirect({ method: 'POST' }, returnUrl);

    return response.toString();
  }

  /**
   * Build DTMF Gather for 6-digit OTP Code
   */
  buildEnterOtpResponse(language = 'en', baseUrl) {
    const response = new twilio.twiml.VoiceResponse();
    const actionUrl = `${baseUrl}/api/telephony/verify/otp`;
    const promptMsg = PROMPTS.enterOtp[language] || PROMPTS.enterOtp.en;

    const gather = response.gather({
      input: 'dtmf',
      numDigits: 6,
      timeout: 10,
      action: actionUrl,
      method: 'POST'
    });

    this.sayInVoice(gather, promptMsg, language);

    // Fallback if silent / timeout
    const fallbackMsg = PROMPTS.verificationFailed[language] || PROMPTS.verificationFailed.en;
    this.sayInVoice(response, fallbackMsg, language);
    const returnUrl = `${baseUrl}/api/telephony/process-speech?silence=1`;
    response.redirect({ method: 'POST' }, returnUrl);

    return response.toString();
  }

  /**
   * Helper to get public status callback webhook URL
   */
  getStatusCallbackUrl(baseUrl) {
    return `${baseUrl}/api/telephony/status-callback`;
  }

  /**
   * Parse caller language selection from DTMF digits or speech transcript
   */
  parseLanguageSelection(digits, speechResult) {
    if (digits) {
      const d = String(digits).trim();
      if (d === '1') return 'en';
      if (d === '2') return 'hi';
      if (d === '3') return 'gu';
    }

    if (speechResult && typeof speechResult === 'string') {
      const s = speechResult.toLowerCase();
      if (s.includes('english') || s.includes('inglis') || s.includes('one')) return 'en';
      if (s.includes('hindi') || s.includes('हिन्दी') || s.includes('हिंदी') || s.includes('two') || s.includes('दो')) return 'hi';
      if (s.includes('gujarati') || s.includes('ગુજરાતી') || s.includes('gujrati') || s.includes('three') || s.includes('ત્રણ')) return 'gu';
    }

    return null;
  }

  /**
   * Parse caller confirmation (Yes / No)
   */
  parseConfirmation(digits, speechResult) {
    if (digits) {
      const d = String(digits).trim();
      if (d === '1') return true;
      if (d === '2') return false;
    }

    if (speechResult && typeof speechResult === 'string') {
      const s = speechResult.toLowerCase().trim();
      if (
        s.includes('yes') ||
        s.includes('confirm') ||
        s.includes('sure') ||
        s.includes('हाँ') ||
        s.includes('हा') ||
        s.includes('હા') ||
        s.includes('કરો') ||
        s.includes('બરાબર')
      ) {
        return true;
      }
      if (
        s.includes('no') ||
        s.includes('cancel') ||
        s.includes('nahi') ||
        s.includes('नहीं') ||
        s.includes('ना') ||
        s.includes('ના') ||
        s.includes('રદ')
      ) {
        return false;
      }
    }

    return null;
  }
}

module.exports = {
  telephonyService: new TelephonyService(),
  PROMPTS,
  VOICE_CONFIG
};
