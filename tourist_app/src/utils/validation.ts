import type { SupportedLanguage } from '../types/models';

export interface OnboardingFormInput {
  fullName: string;
  age: string;
  nationality: string;
  phoneNumber: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  medicalNotes: string;
  bloodGroup: string;
  preferredLanguage: SupportedLanguage;
  consentLocationMonitoring: boolean;
  consentEmergencyDataSharing: boolean;
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

const PHONE_REGEX = /^\+?[0-9\s-]{8,16}$/;
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export function validateOnboardingForm(input: OnboardingFormInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (input.fullName.trim().length < 2) {
    errors.fullName = 'Please enter your full name (at least 2 characters).';
  }

  const parsedAge = Number(input.age);
  if (!Number.isFinite(parsedAge) || parsedAge < 5 || parsedAge > 110) {
    errors.age = 'Please enter a valid age between 5 and 110.';
  }

  if (input.nationality.trim().length < 2) {
    errors.nationality = 'Please enter your nationality.';
  }

  if (!PHONE_REGEX.test(input.phoneNumber.trim())) {
    errors.phoneNumber = 'Enter a valid phone number (8–16 digits, optional + code).';
  }

  if (input.emergencyContactName.trim().length < 2) {
    errors.emergencyContactName = 'Please provide an emergency contact name.';
  }

  if (!PHONE_REGEX.test(input.emergencyContactPhone.trim())) {
    errors.emergencyContactPhone = 'Enter a valid emergency contact phone number.';
  }

  if (
    input.emergencyContactPhone.trim().replace(/\D/g, '') !== '' &&
    input.emergencyContactPhone.trim().replace(/\D/g, '') ===
      input.phoneNumber.trim().replace(/\D/g, '')
  ) {
    errors.emergencyContactPhone =
      'Emergency contact phone should differ from your own phone number.';
  }

  const bg = input.bloodGroup.trim().toUpperCase();
  if (bg.length > 0 && !BLOOD_GROUPS.includes(bg)) {
    errors.bloodGroup = 'Use standard blood group (e.g. O+, A-, AB+) or leave blank.';
  }

  if (!input.consentLocationMonitoring) {
    errors.consentLocationMonitoring =
      'Explicit consent to location monitoring during active trips is required.';
  }

  if (!input.consentEmergencyDataSharing) {
    errors.consentEmergencyDataSharing =
      'Explicit consent to share emergency data with authorized safety officers is required.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
