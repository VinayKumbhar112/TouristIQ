import type { TranslationDict } from './en';

export const hi: TranslationDict = {
  common: {
    appName: 'TouristIQ यात्री',
    demoBanner: 'डेमो / सिमुलेशन मोड — यहाँ के अलर्ट या SOS वास्तविक बचाव दल को नहीं भेजे जाते',
    online: 'ऑनलाइन',
    offline: 'ऑफ़लाइन मोड',
    weakSignal: 'कमज़ोर सिग्नल',
    acknowledge: 'समझ लिया',
    cancel: 'रद्द करें',
    continue: 'आगे बढ़ें',
    back: 'वापस',
    save: 'सहेजें',
    retrySync: 'अभी सिंक करें',
    lastSynced: 'अंतिम सिंक',
    neverSynced: 'अभी सिंक नहीं हुआ',
  },
  safetyStatus: {
    SAFE: 'सुरक्षित',
    CAUTION: 'सावधानी',
    HIGH_RISK: 'उच्च जोखिम',
    CRITICAL: 'अत्यंत गंभीर',
  },
  home: {
    title: 'आपकी सुरक्षा स्थिति',
    quickActions: 'त्वरित विकल्प',
    startTrip: 'नई यात्रा शुरू करें',
    continueTrip: 'सक्रिय यात्रा खोलें',
    viewSafetyMap: 'सुरक्षा मानचित्र देखें',
    checkInSafe: 'मैं सुरक्षित हूँ',
    needGuidance: 'मार्गदर्शन चाहिए',
    emergencySos: 'आपातकालीन SOS',
    noActiveTrip: 'अभी कोई सक्रिय यात्रा नहीं है',
    locationTrackingOff: 'गोपनीयता के लिए यात्रा के बाहर लोकेशन ट्रैकिंग बंद रहती है।',
  },
  sos: {
    title: 'आपातकालीन SOS',
    confirmTitle: 'आपातकालीन SOS भेजें?',
    countdownSubtitle: 'रद्द न करने पर {seconds} सेकंड में भेजा जाएगा।',
    whatWillHappen:
      'आपकी यात्री आईडी, वर्तमान और अंतिम GPS स्थान, बैटरी, सिग्नल और आपातकालीन संपर्क अधिकारियों को भेजे जाएंगे।',
    disclaimer:
      'TouristIQ स्थानीय आपातकालीन सेवाओं (112 या 108) का विकल्प नहीं है। मोबाइल नेटवर्क होने पर सीधे कॉल भी करें।',
    cancelSos: 'SOS रद्द करें',
    sendNow: 'तुरंत SOS भेजें',
    sentTitle: 'SOS दर्ज किया गया',
  },
  checkIn: {
    title: 'सुरक्षा चेक-इन और सहायता',
    iAmSafe: 'मैं सुरक्षित हूँ',
    needGuidance: 'मुझे मार्गदर्शन चाहिए',
    needMedical: 'मुझे चिकित्सा सहायता चाहिए',
    iAmLost: 'मैं रास्ता भटक गया हूँ',
    cancelTrip: 'सक्रिय यात्रा रद्द करें',
  },
  nav: {
    home: 'होम',
    map: 'मैप',
    alerts: 'अलर्ट',
    checkIn: 'चेक-इन',
    profile: 'प्रोफ़ाइल',
  },
};
