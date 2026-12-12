import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

// No business id here: it always comes from the director's token.
export class AddBusinessUserDto {
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  Name: string;

  @IsString()
  @MinLength(3)
  @MaxLength(30)
  Phone: string;

  @IsEmail()
  Email: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  Password: string;
}
