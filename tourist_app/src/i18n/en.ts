export const en = {
  common: {
    appName: 'TouristIQ Tourist',
    demoBanner: 'DEMO / SIMULATION MODE — Alerts & SOS here do not dispatch real emergency teams',
    online: 'Online',
    offline: 'Offline Mode',
    weakSignal: 'Weak Signal',
    acknowledge: 'Acknowledge',
    cancel: 'Cancel',
    continue: 'Continue',
    back: 'Back',
    save: 'Save',
    retrySync: 'Sync Now',
    lastSynced: 'Last synced',
    neverSynced: 'Not synced yet',
  },
  safetyStatus: {
    SAFE: 'Safe',
    CAUTION: 'Caution',
    HIGH_RISK: 'High Risk',
    CRITICAL: 'Critical Alert',
  },
  home: {
    title: 'Your Safety Status',
    quickActions: 'Quick Actions',
    startTrip: 'Start New Trip',
    continueTrip: 'Open Active Trip',
    viewSafetyMap: 'View Safety Map',
    checkInSafe: 'I Am Safe',
    needGuidance: 'Need Guidance',
    emergencySos: 'Emergency SOS',
    noActiveTrip: 'No active trip right now',
    locationTrackingOff: 'Location tracking is paused outside trips for your privacy.',
  },
  sos: {
    title: 'Emergency SOS',
    confirmTitle: 'Send Emergency SOS?',
    countdownSubtitle: 'Sending automatically in {seconds}s unless you cancel.',
    whatWillHappen:
      'Your Tourist ID, live & last known GPS coordinates, battery, signal status, active hazards, and emergency contact details will be sent to safety officers and saved offline until confirmed.',
    disclaimer:
      'TouristIQ does not replace local emergency services (such as 112 or 108). If you have mobile signal and life-threatening danger, also call local emergency services directly.',
    cancelSos: 'Cancel SOS',
    sendNow: 'Send SOS Immediately',
    sentTitle: 'SOS Recorded & Queued',
  },
  checkIn: {
    title: 'Safety Check-In & Help',
    iAmSafe: 'I Am Safe',
    needGuidance: 'I Need Guidance',
    needMedical: 'I Need Medical Help',
    iAmLost: 'I Am Lost',
    cancelTrip: 'Cancel Active Trip',
  },
  nav: {
    home: 'Home',
    map: 'Map',
    alerts: 'Alerts',
    checkIn: 'Check-In',
    profile: 'Profile',
  },
};

export type TranslationDict = typeof en;
