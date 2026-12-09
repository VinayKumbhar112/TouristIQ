import type { TranslationDict } from './en';

export const mr: TranslationDict = {
  common: {
    appName: 'TouristIQ प्रवासी',
    demoBanner: 'डेमो / सिम्युलेशन मोड — येथील सूचना किंवा SOS प्रत्यक्ष बचाव पथकाला जात नाहीत',
    online: 'ऑनलाइन',
    offline: 'ऑफलाइन मोड',
    weakSignal: 'कमकुवत सिग्नल',
    acknowledge: 'मान्य करा',
    cancel: 'रद्द करा',
    continue: 'पुढे जा',
    back: 'मागे',
    save: 'जतन करा',
    retrySync: 'आता सिंक करा',
    lastSynced: 'शेवटचे सिंक',
    neverSynced: 'अद्याप सिंक नाही',
  },
  safetyStatus: {
    SAFE: 'सुरक्षित',
    CAUTION: 'सावधानता',
    HIGH_RISK: 'जास्त धोका',
    CRITICAL: 'अत्यंत गंभीर',
  },
  home: {
    title: 'तुमची सुरक्षितता स्थिती',
    quickActions: 'त्वरित कृती',
    startTrip: 'नवीन सहल सुरू करा',
    continueTrip: 'सक्रिय सहल उघडा',
    viewSafetyMap: 'सुरक्षा नकाशा पहा',
    checkInSafe: 'मी सुरक्षित आहे',
    needGuidance: 'मदत / मार्गदर्शन हवे',
    emergencySos: 'आपत्कालीन SOS',
    noActiveTrip: 'सध्या कोणतीही सक्रिय सहल नाही',
    locationTrackingOff: 'गोपनीयतेसाठी सहलीशिवाय लोकेशन ट्रॅकिंग बंद आहे.',
  },
  sos: {
    title: 'आपत्कालीन SOS',
    confirmTitle: 'आपत्कालीन SOS पाठवायचा का?',
    countdownSubtitle: 'रद्द न केल्यास {seconds} सेकंदांत पाठवले जाईल.',
    whatWillHappen:
      'तुमचा प्रवासी आयडी, सध्याचे आणि शेवटचे ज्ञात GPS स्थान, बॅटरी, सिग्नल आणि आपत्कालीन संपर्क अधिकाऱ्यांना पाठवले जातील.',
    disclaimer:
      'TouristIQ स्थानिक आपत्कालीन सेवांची (112 किंवा 108) जागा घेत नाही. सिग्नल असल्यास थेट कॉल करा.',
    cancelSos: 'SOS रद्द करा',
    sendNow: 'तात्काळ SOS पाठवा',
    sentTitle: 'SOS नोंदवला गेला',
  },
  checkIn: {
    title: 'सुरक्षा चेक-इन आणि मदत',
    iAmSafe: 'मी सुरक्षित आहे',
    needGuidance: 'मला मार्गदर्शन हवे आहे',
    needMedical: 'मला वैद्यकीय मदत हवी आहे',
    iAmLost: 'मी रस्ता चुकलो आहे',
    cancelTrip: 'सक्रिय सहल रद्द करा',
  },
  nav: {
    home: 'मुख्य',
    map: 'नकाशा',
    alerts: 'इशारे',
    checkIn: 'चेक-इन',
    profile: 'प्रोफाइल',
  },
};
