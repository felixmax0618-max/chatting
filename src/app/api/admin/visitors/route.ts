import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { jwtVerify } from "jose";
import { prisma } from "@/lib/prisma";
async function allowed() {
 const token=(await cookies()).get("fgc_admin")?.value;
 if(!token||!process.env.SESSION_SECRET||process.env.SESSION_SECRET.length<32)return false;
 try{const {payload}=await jwtVerify(token,new TextEncoder().encode(process.env.SESSION_SECRET));return payload.role==="admin";}catch{return false;}
}
export async function DELETE(req:Request) {
 if(!(await allowed()))return NextResponse.json({error:"Administrator sign-in required."},{status:401});
 const {id}=await req.json();
 if(typeof id!=="string"||!id)return NextResponse.json({error:"A valid ID is required."},{status:400});
 await prisma.visitor.delete({where:{id}});
 return NextResponse.json({ok:true});
}
