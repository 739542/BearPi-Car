// 手机驾驶舱唯一的板端通信函数（编译前由 embed_web.py 替换进 app.js 并烧进芯片）
async function api(action,body={}) {
 // 急速模式下把借钥匙指令 arm 改发成 arm-fast，告诉车端解锁 100% 占空比上限
 let command=action==='arm' && body.fast ? 'arm-fast' : action;
 if(action==='drive'){
   const {x,y,session,seq}=body,rad=Math.hypot(x,y);
   let l=0,r=0;
   // 死区过滤：油门太小不算输入，防止手指轻放误触发
   if(Math.abs(y)>.07 && rad>.10){
     let a=y+x,b=y-x;

     // 差速混控 + 归一化缩放到车端要求的 [-30, 30]
     const gain=30*Math.min(1,(rad-.10)/.90)/Math.max(Math.abs(a),Math.abs(b));
     // y<0（倒车）时按真车习惯交换左右转向并平滑过渡，保持倒车转向直觉
     if(y<0){const band=Math.abs(x)*Math.tan(Math.PI/18);
       if(-y>=band)[a,b]=[b,a];else {const f=-y/band;[a,b]=[a+(b-a)*f,b+(a-b)*f]}}
     l=Math.round(gain*a);r=Math.round(gain*b);
   }
   if(body.reverse){l=-l;r=-r}

   /* 拼成纯文本协议发给车端 wireless.c 的 control() */
   command='drive '+session+' '+seq+' '+l+' '+r;
 }
 // 1.1 秒请求超时自动取消，防止断网网页卡死；带 X-Car-Control: 1 防误触
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),1100);
 try {
   const res=await fetch('/control',{method:'POST',headers:{'X-Car-Control':'1'},body:command,signal:ctrl.signal});
   const result=await res.json();if(!res.ok)throw Error(result.error);return result;
 }finally{clearTimeout(timer)}
}
