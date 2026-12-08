export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { SignJWT,jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";

const COOKIE="fgc_admin";
function secret(){const s=process.env.SESSION_SECRET;if(!s||s.length<32)throw new Error("SESSION_SECRET must contain at least 32 characters.");return new TextEncoder().encode(s);}
async function isAdmin(){const token=(await cookies()).get(COOKIE)?.value;if(!token)return false;try{const {payload}=await jwtVerify(token,secret());return payload.role==="admin";}catch{return false;}}
async function dashboard(){
 const [visitors,users,rooms,locations]=await Promise.all([
  prisma.visitor.findMany({orderBy:{lastSeen:"desc"},include:{user:{select:{id:true,username:true}},locations:{orderBy:{createdAt:"desc"},take:50}}}),
  prisma.user.findMany({select:{id:true,username:true,createdAt:true},orderBy:{createdAt:"desc"}}),
  prisma.room.findMany({include:{_count:{select:{messages:true}}},orderBy:{createdAt:"desc"}}),
  prisma.locationEvent.findMany({include:{visitor:{select:{displayName:true,user:{select:{id:true,username:true}}}}},orderBy:{createdAt:"desc"},take:1000})
 ]);
 const now=Date.now();return {visitors:visitors.map(v=>({...v,online:v.online&&now-v.lastSeen.getTime()<90000})),users,rooms,locations};
}
export async function POST(req:Request){
 const {password}=await req.json();const hash=process.env.ADMIN_PASSWORD_HASH;
 if(!hash)return NextResponse.json({error:"Administrator password is not configured."},{status:503});
 if(typeof password!=="string"||!(await bcrypt.compare(password,hash)))return NextResponse.json({error:"The administrator password is incorrect."},{status:401});
 const token=await new SignJWT({role:"admin"}).setProtectedHeader({alg:"HS256"}).setIssuedAt().setExpirationTime("2h").sign(secret());
 const response=NextResponse.json(await dashboard(), { headers: { "Cache-Control": "no-store, max-age=0" } });
 response.cookies.set(COOKIE,token,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"strict",path:"/",maxAge:7200});
 return response;
}
export async function GET(){if(!(await isAdmin()))return NextResponse.json({error:"Administrator sign-in required."},{status:401});return NextResponse.json(await dashboard(), { headers: { "Cache-Control": "no-store, max-age=0" } });}
