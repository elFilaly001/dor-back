import { Injectable } from '@nestjs/common';
import {PrismaService} from '../prisma/prisma.service';
import { I18nContext,I18nService } from 'nestjs-i18n';
import { BusinessUsersDto , AddBusinessUserDto } from './DTO/BusinessUsers.dto';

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


    async AddBusinessUser(data : AddBusinessUserDto) {

        const existingUser = await this.prisma.user.findUnique({
            where: {
                email: data.Email,
            },
        });

        if (existingUser) {
            throw new Error(this.error('USER_ALREADY_EXISTS'));
        }

        try {

        const newUser = await this.prisma.user.create({
            data: {
                fullName: data.Name,
                phone: data.Phone,
                email: data.Email,
                passwordHash: data.Password,
                role: 'EMP',
                business: {
                    connect: {
                        id: data.BusinessId,
                    },
                },
            },
        });

        return {
            message: this.message('USER_CREATED_SUCCESSFULLY'),
            userId: newUser.id,
        };
    }catch (error) {
        throw new Error(this.error('USER_CREATION_FAILED'));
    }
    }


    async getAllBusinessUser(BusinessID: BusinessUsersDto) {

        const users = await this.prisma.user.findMany({
            where: {
                businessId: BusinessID.BusinessId,
                role: 'EMP',
            },
            select: {
                id: true,
                email: true,
                role: true,
                createdAt: true,
            },
        });

    }
}
