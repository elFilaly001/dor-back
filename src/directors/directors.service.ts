import { ConflictException, Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';
import {PrismaService} from '../prisma/prisma.service';
import { I18nContext,I18nService } from 'nestjs-i18n';
import { AddBusinessUserDto } from './DTO/BusinessUsers.dto';

@Injectable()
export class DirectorsService {

    constructor( private readonly prisma: PrismaService,
                 private readonly i18n: I18nService) {}


    private message(key: string): string {
    return this.i18n.t(`messages.${key}`, {
      lang: I18nContext.current()?.lang,
    }) as string;
  }

  private error(key: string): string {
    return this.i18n.t(`errors.${key}`, {
      lang: I18nContext.current()?.lang,
    }) as string;
  }


  private emails(key: string): string {
    return this.i18n.t(`emails.${key}`, {
      lang: I18nContext.current()?.lang,
    }) as string;
  }


    // businessId must come from the verified token, never from the request.
    async AddBusinessUser(businessId: string, data: AddBusinessUserDto) {

        const email = data.Email.trim().toLowerCase();
        const passwordHash = await argon2.hash(data.Password);

        try {
            const newUser = await this.prisma.user.create({
                data: {
                    fullName: data.Name,
                    phone: data.Phone,
                    email,
                    passwordHash,
                    role: 'EMP',
                    business: {
                        connect: {
                            id: businessId,
                        },
                    },
                },
            });

            return {
                message: this.message('USER_CREATED_SUCCESSFULLY'),
                userId: newUser.id,
            };
        } catch (error: any) {
            if (error?.code === 'P2002') {
                throw new ConflictException(this.error('USER_ALREADY_EXISTS'));
            }
            throw error;
        }
    }


    async getAllBusinessUser(businessId: string) {

        return this.prisma.user.findMany({
            where: {
                businessId,
                role: 'EMP',
                deletedAt: null,
            },
            select: {
                id: true,
                fullName: true,
                email: true,
                role: true,
                createdAt: true,
            },
        });
    }
}
