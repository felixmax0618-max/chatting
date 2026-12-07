import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
export async function GET(_req:Request,{params}:{params:Promise<{roomId:string}>}) {
 const session=await getSession(); if(!session?.userId)return NextResponse.json({error:"Please sign in."},{status:401});
 const {roomId}=await params; const member=await prisma.roomMember.findUnique({where:{roomId_userId:{roomId,userId:session.userId}}}); if(!member)return NextResponse.json({error:"Conversation not found."},{status:404});
 const messages=await prisma.message.findMany({where:{roomId},include:{user:{select:{id:true,username:true}}},orderBy:{createdAt:"asc"},take:200}); return NextResponse.json({messages});
}
