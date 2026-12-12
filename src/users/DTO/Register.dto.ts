import { Type } from 'class-transformer';
import {
  IsDefined,
  IsEmail,
  IsObject,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export enum RegisterRole {
  DIR = 'DIR',
  EMP = 'EMP',
}

export class RegisterUserDto {
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  fullName: string;

  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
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
  @MaxLength(100)
  name: string;

  @IsString()
  @MinLength(3)
  @MaxLength(200)
  address: string;

  @IsString()
  @MinLength(3)
  @MaxLength(30)
  phone: string;

  @IsObject()
  openingHours: OpeningHours;
}


export class RegisterUserAndBusinessDto {
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => RegisterUserDto)
  user: RegisterUserDto;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => RegisterBusinessDto)
  business: RegisterBusinessDto;
}