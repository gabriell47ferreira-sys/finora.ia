import { describe, it, expect } from 'vitest';
import { AI_CONSENT_VERSION, migrateProfilePrivacy } from './database';
import { UserProfile } from '../types/finance';

const baseProfile: UserProfile = {
  id: 'user_profile',
  name: 'Gabriel',
  initialBalance: 0,
  currency: 'BRL',
  aiExternalConsent: true,
  hasCompletedOnboarding: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('migrateProfilePrivacy', () => {
  it('desliga o consentimento automático e remove a chave embutida em texto puro', () => {
    const updates = migrateProfilePrivacy({ ...baseProfile, apiKeyCustom: 'AIzaChaveDoBuild' });
    expect(updates).toEqual({
      aiExternalConsent: false,
      aiConsentVersion: AI_CONSENT_VERSION,
      apiKeyCustom: undefined,
    });
    expect(updates && 'apiKeyCustom' in updates).toBe(true);
  });

  it('mantém a chave própria do usuário (salva criptografada, formato IV:CIPHERTEXT)', () => {
    const updates = migrateProfilePrivacy({ ...baseProfile, apiKeyCustom: 'aXY=:Y2lwaGVy' });
    expect(updates).toEqual({ aiExternalConsent: false, aiConsentVersion: AI_CONSENT_VERSION });
  });

  it('não altera perfis já migrados (preserva a escolha do usuário)', () => {
    expect(
      migrateProfilePrivacy({ ...baseProfile, aiConsentVersion: AI_CONSENT_VERSION, aiExternalConsent: true })
    ).toBeNull();
  });
});
