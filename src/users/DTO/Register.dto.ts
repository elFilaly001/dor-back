import { isJsonNull } from '@prisma/client/runtime/client';
import {
  IsEmail,
  IsEnum,
  IsObject,
  IsString,
  IsUUID,
  MinLength,
} from 'class-validator';

export enum RegisterRole {
  DIR = 'DIR',
  EMP = 'EMP',
}

export class RegisterUserDto {
  @IsString()
  @MinLength(3)
  fullName: string;

  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  password: string;
}

export type OpeningDay =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

export type OpeningHours = Record<OpeningDay, string[]>;

export class RegisterBusinessDto {
  @IsString()
  @MinLength(3)
  name: string;

  @IsString()
  @MinLength(3)
  address: string;

  @IsString()
  @MinLength(3)
  phone: string;

  @IsObject()
  openingHours: OpeningHours;
}


export class RegisterUserAndBusinessDto {
  @IsObject()
  user: RegisterUserDto;

  @IsObject()
  business: RegisterBusinessDto;
}