import { IsEmail, IsString } from 'class-validator';


export class BusinessUsersDto {

  @IsString()
  BusinessId: string;
}

export class AddBusinessUserDto {
    @IsString()
    Name: string;

    @IsString()
    Phone: string;

    @IsEmail()
    Email: string;

    @IsString()
    Password: string;

    @IsString()
    BusinessId: string;
}