import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import type { OAuthProvider } from '@vdvoem/shared';
import { config } from '../config.js';

/** Проверенные данные из id-токена провайдера. */
export interface OAuthProfile {
  provider: OAuthProvider;
  /** Неизменный id пользователя у провайдера. */
  subject: string;
  email: string | null;
  /** Провайдер подтвердил, что email принадлежит пользователю. */
  emailVerified: boolean;
  name: string | null;
}

interface ProviderSpec {
  jwksUrl: string;
  issuers: string[];
  audiences: () => readonly string[];
  notConfigured: string;
}

const PROVIDERS: Record<OAuthProvider, ProviderSpec> = {
  google: {
    jwksUrl: 'https://www.googleapis.com/oauth2/v3/certs',
    issuers: ['https://accounts.google.com', 'accounts.google.com'],
    audiences: () => config.oauth.googleClientIds,
    notConfigured: 'Вход через Google пока не настроен на сервере',
  },
  apple: {
    jwksUrl: 'https://appleid.apple.com/auth/keys',
    issuers: ['https://appleid.apple.com'],
    audiences: () => config.oauth.appleClientIds,
    notConfigured: 'Вход через Apple пока не настроен на сервере',
  },
};

/** Apple присылает булевы поля то строкой, то булевым значением. */
function truthy(v: unknown): boolean {
  return v === true || v === 'true';
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

/**
 * Проверка id-токенов Google и Apple: подпись по публичным ключам провайдера
 * (кэшируются jose), издатель, срок и получатель (наш client ID).
 */
@Injectable()
export class OAuthVerifier {
  private readonly jwks = new Map<OAuthProvider, ReturnType<typeof createRemoteJWKSet>>();

  async verify(provider: OAuthProvider, idToken: string): Promise<OAuthProfile> {
    const spec = PROVIDERS[provider];
    const audience = spec.audiences();
    if (audience.length === 0) throw new ServiceUnavailableException(spec.notConfigured);

    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(idToken, this.keys(provider), {
        issuer: spec.issuers,
        audience: [...audience],
        clockTolerance: 60,
      }));
    } catch {
      throw new UnauthorizedException('Не удалось подтвердить вход, попробуйте ещё раз');
    }
    if (!payload.sub) throw new UnauthorizedException('Не удалось подтвердить вход, попробуйте ещё раз');

    const email = str(payload.email)?.toLowerCase() ?? null;
    return {
      provider,
      subject: payload.sub,
      email,
      emailVerified: !!email && truthy(payload.email_verified),
      name: str(payload.name) ?? str(payload.given_name),
    };
  }

  protected keys(provider: OAuthProvider): Parameters<typeof jwtVerify>[1] {
    let set = this.jwks.get(provider);
    if (!set) {
      set = createRemoteJWKSet(new URL(PROVIDERS[provider].jwksUrl));
      this.jwks.set(provider, set);
    }
    return set;
  }
}
