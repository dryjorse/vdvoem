import { ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import type { AuthResponse, LoginInput, Me, RegisterInput } from '@vdvoem/shared';
import { DB, type Db } from '../db/db.module.js';
import { users, type User } from '../db/schema.js';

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
    if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
      throw new UnauthorizedException('Неверный email или пароль');
    }
    return this.issue(user);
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
