import { BadRequestException, ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { and, eq } from 'drizzle-orm';
import type { AuthResponse, LoginInput, Me, OAuthLoginInput, RegisterInput } from '@vdvoem/shared';
import { DB, type Db } from '../db/db.module.js';
import { authIdentities, users, type User } from '../db/schema.js';
import { OAuthVerifier, type OAuthProfile } from './oauth.verifier.js';

export interface JwtPayload {
  sub: string;
}

export function toMe(u: User): Me {
  return { id: u.id, name: u.name, email: u.email };
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(JwtService) private readonly jwt: JwtService,
    @Inject(OAuthVerifier) private readonly oauth: OAuthVerifier,
  ) {}

  async register(input: RegisterInput): Promise<AuthResponse> {
    const passwordHash = await bcrypt.hash(input.password, 10);
    const [user] = await this.db
      .insert(users)
      .values({ email: input.email, name: input.name, passwordHash })
      .onConflictDoNothing({ target: users.email })
      .returning();
    if (!user) throw new ConflictException('Этот email уже зарегистрирован');
    return this.issue(user);
  }

  async login(input: LoginInput): Promise<AuthResponse> {
    const user = await this.db.query.users.findFirst({ where: eq(users.email, input.email) });
    if (user && !user.passwordHash) {
      throw new UnauthorizedException('Этот аккаунт создан через Google или Apple. Войдите той же кнопкой');
    }
    if (!user || !(await bcrypt.compare(input.password, user.passwordHash!))) {
      throw new UnauthorizedException('Неверный email или пароль');
    }
    return this.issue(user);
  }

  /**
   * Вход через Google или Apple. Ищем пользователя по id у провайдера, затем по
   * подтверждённому email (так вход через Google попадает в уже созданный по
   * паролю аккаунт), иначе создаём нового.
   */
  async oauthLogin(input: OAuthLoginInput): Promise<AuthResponse> {
    const profile = await this.oauth.verify(input.provider, input.idToken);
    return this.issue(await this.userForProfile(profile, input.name));
  }

  /** Отдельно от проверки токена, чтобы покрыть тестами без сети. */
  async userForProfile(profile: OAuthProfile, nameHint?: string): Promise<User> {
    const linked = await this.db
      .select({ user: users })
      .from(authIdentities)
      .innerJoin(users, eq(users.id, authIdentities.userId))
      .where(and(eq(authIdentities.provider, profile.provider), eq(authIdentities.subject, profile.subject)))
      .limit(1);
    if (linked[0]) return linked[0].user;

    if (!profile.email) {
      throw new BadRequestException('Провайдер не передал email. Разрешите доступ к email и попробуйте снова');
    }

    return this.db.transaction(async (tx) => {
      let user = await tx.query.users.findFirst({ where: eq(users.email, profile.email!) });
      if (user && !profile.emailVerified) {
        // Не привязываем к чужому аккаунту по email, который провайдер не подтвердил.
        throw new ConflictException('Этот email уже зарегистрирован. Войдите по паролю');
      }
      if (!user) {
        const name = (nameHint?.trim() || profile.name || profile.email!.split('@')[0] || 'Я').slice(0, 40);
        [user] = await tx.insert(users).values({ email: profile.email!, name, passwordHash: null }).returning();
      }
      await tx
        .insert(authIdentities)
        .values({ userId: user!.id, provider: profile.provider, subject: profile.subject, email: profile.email })
        .onConflictDoNothing();
      return user!;
    });
  }

  async getUser(id: string): Promise<User | undefined> {
    return this.db.query.users.findFirst({ where: eq(users.id, id) });
  }

  async setPushToken(userId: string, token: string): Promise<void> {
    await this.db.update(users).set({ pushToken: token }).where(eq(users.id, userId));
  }

  /** Проверка токена для WebSocket-рукопожатия. */
  verify(token: string): JwtPayload {
    return this.jwt.verify<JwtPayload>(token);
  }

  private issue(user: User): AuthResponse {
    return { token: this.jwt.sign({ sub: user.id } satisfies JwtPayload), user: toMe(user) };
  }
}
