#!/usr/bin/env node
// Cuts the short excerpts of original code shown in the paused view out of
// reference/SecondReality and writes src/explain/original.json.
// Each segment is [after, first line, last line]; matching starts below `after`.

import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] ?? 'reference/SecondReality');
const spec = {
  'alku.titles': ['ALKU/MAIN.C', ['else if(y<128*3)', 'palette2[y+0]=(fade2[y+0]', 'palette2[y+2]=(fade2[y+2]'], ['fade2[y+2]=palette[0x3*3+2]', 'for(a=192;a<768;a++)', 'for(a=192;a<768;a++)']],
  'alku.scroll': ['ALKU/MAIN.C', ['if(mode==1) ascrolltext', 'cop_start=a/4+p*88;', 'a+=1; p^=1;']],
  'alku.credits': ['ALKU/ASMYT.ASM', ['@@l3:', 'REPT 20', 'ENDM']],
  'ships.background': ['VISU/C/U2A.C', ['scene0=scenem=readfile(tmpname);', 'memcpy(scene0+16+192*3,bg+16,64*3);', 'bg2[u++]=a;']],
  'boom.film': ['PAM/ANIM.C', ['while((ftell(out)&15)!=0)', 'while(cnt<64000)', 'fputc(-a,out);']],
  'title.fade': ['BEG/BEG.C', ['lineblit(', 'for(c=0;c<=128;c++)', 'setpalarea(pal2,0,254);']],
  'glenz.floor': ['GLENZ/MAIN.C', ['yy=0; ya=0;', 'y=yy/16;', 'if(y2!=y1)'], ['memset(pd,0,320);', 'for(c=0,ry=y1;', 'memcpy(pd,fcrow[c/256],320);']],
  'glenz.bounce': ['GLENZ/MAIN.C', ['if(frame<640+70)', 'yposa+=31;', 'jelloa=0;'], ['else if(ypos<-2800)', 'yscale=xscale=', 'jelloa-=a;']],
  'glenz.faces': ['GLENZ/VEC.ASM', ['mov cs:rolused[bx],0', 'shr al,1', 'mov es:[bx-2],ax'], ['@@rc2:', 'shl al,3', 'mov es:[bx-2],al']],
  'glenz.two': ['GLENZ/VEC.ASM', ['demo_glz2 PROC NEAR', 'jc @@1', 'mov es:[bx-2],al']],
  'glenz.edges': ['GLENZ/NEW.ASM', ['ng_pass3 PROC NEAR', '@@21: cmp dx,cx', 'xor al,cl'], ['fillmacro MACRO', 'l1: mov ah,al', 'loop l1']],
  'tunnel.queue': ['TUNNELI/TUN10.PAS', ['repeat', 'putki[100].x :=', 'inc(sx);']],
  'tunnel.dots': ['TUNNELI/TUN10.PAS', ['mov    bp,BY', '@a:', 'jnz    @a']],
  'techno.rings': ['TECHNO/KOEB.ASM', ['do_interference PROC', 'mov si,cs:palanimc', 'mov cs:palanimc,si'], ['@@pf1:', 'mov si,cs:palanimc', 'call mixpal']],
  'techno.interference': ['TECHNO/KOEA.ASM', ['do_interference PROC', 'add si,OFFSET pal1', 'call outpal'], ['add si,OFFSET pal1', 'add si,OFFSET pal2', 'call outpal']],
  'techno.wobble': ['TECHNO/KOEA.ASM', ['do_interference PROC', 'mov bx,cs:_sin1024[bp]', 'add si,cs:overya'], ['mov cs:scrnpos,ax', 'mov bx,cs:scrnpos', 'mov ah,bl']],
  'techno.columns': ['TECHNO/KOE.C', ['for(b=0;b<4 &&', 'for(a=256;', 'else flash(0);']],
  'techno.bars': ['TECHNO/KOE.C', ['int doit1(int count)', '_asm mov dx,3c4h', 'if(pl>15) pl=1;']],
  'techno.bars2': ['TECHNO/KOEA.ASM', ['blit16 PROC', '@@1: zzz=0', 'jmp @@1']],
  'techno.bars3': ['TECHNO/KOE.C', ['int doit3(int count)', 'if(count<333)', 'if(xpos==0) break;'], ['rot2+=17;', 'a=xpos/8;', '_asm out dx,ax']],
  'techno.troll': ['TECHNO/KOE.C', ['count=300;', 'while(', 'count-=dis_waitb();']],
  'panic.collapse': ['PANIC/SHUTDOWN.C', ['ax, 0a013h', 'for(a=32;', '(b-a/2)*320),80);']],
  'forest.scroll': ['FOREST/ROUTINES.ASM', ['mov gs,dx', '@a: lodsw', 'jnz @a']],
  'forest.tint': ['FOREST/READ2.PAS', ['close(f);', 'for x := 0 to sizeof(fbuf)', 'for x := 0 to sizeof(fbuf)'], ['move(pal,fpal,768);', 'fillchar(fpal,32*3', 'fillchar(fpal[128*3]']],
  'forest.thirds': ['FOREST/READ2.PAS', ['call putrouts', '2:begin', 'if scp < 639'], ['{ Loppu looppi }', 'scr(sss);', 'if sss = 2']],
  'lens.curtain': ['LENS/MAIN.C', ['a=frame*2;', 'x=firfade1[y]>>6;', 'firfade2[y]+=firfade2a[y];']],
  'lens.table': ['LENS/ASM.ASM', ['PUBLIC _dorow2', '@@3: mov bx,fs:[bp+2]', 'jnz @@3']],
  'lens.tint': ['LENS/MAIN.C', ['lensys=lenshig/2;', 'for(i=1;i<4;i++)', 'palette[a+i*64*3+2]=c;']],
  'lens.rotate': ['LENS/ASM.ASM', ['PUBLIC _rotate', '@@2: mov ebx,cs:ypos', 'mov si,bx']],
  'lens.row': ['LENS/ASM.ASM', ['PUBLIC _rotate', 'add si,cx', 'mov word ptr cs:[OFFSET @@moda+zzz+2],ax'], ['PUBLIC _rotate', '@@moda: zzz=1000h', 'ENDM']],
  'lens.turned': ['LENS/ASM.ASM', ['PUBLIC _rotate', 'cmp ecx,edx', 'mov cs:ypos,edx']],
  'plasma.waves': ['PLZPART/ASMYT.ASM', ['IF (ccc AND 1) EQ 1', 'lc2_&ccc=$+2', 'add ah, [ds:bx + di']],
  'plasma.weave': ['PLZPART/PLZ.C', ['if(curpal==5', 'asm mov ax, 0a02h', 'for(y=1;y<MAXY;y+=2)'], ['if(curpal==5', 'asm mov ax, 0502h', 'for(y=0;y<MAXY;y+=2)']],
  'plasma.drop': ['PLZPART/COPPER.ASM', ['PROC do_drop', 'mov bx, [cs:bx]', 'mov ah, bl'], ['LABEL dtau Word', 'dw ccc*ccc/4', 'dw ccc*ccc/4']],
  'plasma.palette': ['PLZPART/COPPER.ASM', ['@@lll:', 'mov ax, [ds:si+ccc*2]', 'adc [cs:di+ccc], ah']],
  'cube.texture': ['PLZPART/PLZFILL.C', ['must-orans-viol', 'for(y=0;y<64;y++)', 'dist1[y][x]=sini[y*8]/3;']],
  'cube.scan': ['PLZPART/PLZA.ASM', ['ALIGN 4', 'plz_y&ccc&:', 'mov [es:di+ccc*2-1], ax']],
  'cube.light': ['PLZPART/VECT.C', ['skalaaritulo', 's=(ls_x*nx', 'lls[p]=light_src[p];']],
  'cube.path': ['PLZPART/SPLINE.ASM', ['REPT 8', 'mov ax,ds:[si+3*2*8+ccc]', 'shld cx,bx,1']],
  'dots.balls': ['DOTS/ASM.ASM', ['@@t2:', 'mov ax,word ptr ds:_depthtable1[bp]', 'mov word ptr es:[bx+641],ax']],
  'dots.bounce': ['DOTS/ASM.ASM', [';ball', 'mov ax,ds:_gravity', '@@4: mov ds:[si+2],ax']],
  'dots.shadow': ['DOTS/ASM.ASM', [';shadow', 'mov dx,8', 'add ax,100'], ['mov bx,ds:_rows[bx]', 'mov ax,87+87*256', 'mov ds:[si+6],bx']],
  'dots.erase': ['DOTS/ASM.ASM', ['@@4: mov', 'mov di,ds:[si+8]', 'mov es:[di],eax'], ['@@t2:', 'mov ds:[si+8],bx', 'mov ds:[si+8],bx']],
  'water.scene': ['WATER/DATGEN.PAS', ['procedure zeta', 'for x := 0 to 64000 do', 'inc(tc);']],
  'water.scroll': ['WATER/ROUTINES.ASM', ['mov dx,158*34', '@a1: lodsw', 'jnz @a1']],
  'coman.rays': ['COMAN/MAIN.C', ['xw=xwav; yw=ywav;', 'x=(a-80);', 'ywav+=ya*4;']],
  'coman.column': ['COMAN/THELOOP.INC', ['_@seeko0:', '_@seek1:', 'jge short _@seek1a1']],
  'coman.color': ['COMAN/MAIN.C', ['_asm int 10h', 'for(a=0;a<256;a++)', 'palette[uc+0]=b/3;']],
  'jelly.scroll': ['JPLOGO/JP.C', ['linezoom(vram+y*80,row[y],184);', 'a=64; y=400*64;', 'dis_waitb();']],
  'jelly.lines': ['JPLOGO/JP.C', ['xsc=(400-', 'b=(long)(y-y1)', 'a&=~1;'], ['if(!halt)', 'y1+=y1a;', 'y2a-=a/8;']],
  'city.path': ['VISU/C/U2E.C', ['case 0x30 : pflag', 'l=lsget(pflag);', 'r->z+=l;'], ['if(pflag&0x40)', 'for(b=0;b<9;b++)', 'r->m[b]+=lsget(2);']],
  'city.scene': ['VISU/C/U2E.C', ['co[a].dist=1L;', 'for(a=0;a<ordernum;a++)', 'order[b+1]=c;'], ['// Draw', 'for(a=0;a<ordernum;a++)', 'vis_drawobject(o);']],
  'city.project': ['VISU/ACALC.ASM', ['_calc_project PROC FAR', 'imul ds:_projmuly', 'add eax,ds:_projaddy'], ['mov es:[di+pvlist_y],ax ;store Y', 'mov eax,ds:_projmulx', 'add eax,ds:_projaddx']],
  'city.sides': ['VISU/ADRAW.ASM', ['checkculling PROC NEAR', 'movsx eax,word ptr es:[di+nlist_x]', 'cmc']],
  'city.light': ['VISU/ADRAW.ASM', ['normallight PROC NEAR', 'mov ax,es:[di+nlist_x]', 'add ax,128']],
  'endlogo.rows': ['END/READP.C', ['les di,dest', 'l1: mov al,ds:[si]', 'jb l1']],
  'credits.split': ['CREDITS/TWEAK.ASM', ['PROC C tw_setsplit', 'mov al, 18h', 'out dx, ax ; 8th bit']],
  'credits.slide': ['CREDITS/MAIN.C', ['tw_putpixel(400+x', 'for(y=200*128;', 'tw_setstart('], ['for(a=0;a<200', 'for(y=0,v=0;', 'tw_setstart(']],
  'credits.lines': ['CREDITS/TWEAK.ASM', ['PROC tw_putpixel', 'mov bx, [x]', 'out dx, ax'], ['; select plane', 'mov bx, [x]', 'mov [es:bx], cl']],
  'greetings.ring': ['ENDSCRL/MAIN.C', ['memset(scanbuf', 'outport(0x3c4,0x0102)', 'outport(0x3c4,0x0102)'], ['memset(scanbuf', 'yscrl=(yscrl+1)%401;', 'setstart(']],
  'greetings.planes': ['ENDSCRL/MAIN.C', ['memset(scanbuf', 'for(a=0,x=tstart;', 'scanbuf[3][x/8]^=m;']],
  'greetings.script': ['ENDSCRL/MAIN.C', ['static int line=0;', 'if(line==0)', 'tstart=(639-tstart)/2;']],
  'greetings.loader': ['MAIN/U2.ASM', ['@@skip6b:', 'mov si,OFFSET exe2021', 'mov si,OFFSET exe23'], ['partexecute PROC NEAR', 'call ctrldown', 'call execute']],
};

const squash = (s) => s.replace(/\s+/g, ' ');
const result = {};
for (const [id, [file, ...segments]] of Object.entries(spec)) {
  const lines = fs.readFileSync(path.join(root, file), 'latin1').split(/\r?\n/);
  const find = (text, from) => {
    const i = lines.findIndex((l, n) => n >= from && squash(l).includes(squash(text)));
    if (i < 0) throw new Error(`${id}: "${text}" not found in ${file}`);
    return i;
  };
  const cut = segments.map(([after, first, last]) => {
    const a = find(first, find(after, 0) + 1);
    const b = find(last, a);
    const block = lines.slice(a, b + 1).map((l) => l.replace(/\t/g, '    ').replace(/ {3,};/, '  ;').trimEnd());
    const indent = Math.min(...block.filter(Boolean).map((l) => l.match(/^ */)[0].length));
    return block.map((l) => l.slice(indent)).join('\n');
  });
  result[id] = { file, text: cut.join('\n\n') };
}
fs.writeFileSync('src/explain/original.json', `${JSON.stringify(result, null, 2)}\n`);
console.log(`src/explain/original.json: ${Object.keys(result).length} excerpts`);
