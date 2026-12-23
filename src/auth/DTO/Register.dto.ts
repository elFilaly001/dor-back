import { Transform, Type } from 'class-transformer';
import {
  IsDefined,
  IsEmail,
  IsObject,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { normalizeName, normalizePhone } from '../utils/normalize';
import { IsOpeningHours, type OpeningHours } from '../utils/opening-hours';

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

export class RegisterBusinessDto {
  @Transform(({ value }) => normalizeName(value))
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  name: string;

  @IsString()
  @MinLength(3)
  @MaxLength(200)
  address: string;

  @Transform(({ value }) => normalizePhone(value))
  @IsString()
  @MinLength(3)
  @MaxLength(30)
  phone: string;

  @IsOpeningHours()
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
