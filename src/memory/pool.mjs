// Each physical page is in exactly one set: free, cold, or pinned.
// Only full immutable prefix blocks ever outlive the request that wrote them.
export class PagePool {
  constructor({pages,size,sharing,retain}){
    this.size=size;
    this.sharing=sharing;
    this.retain=retain;
    this.frames=Array.from({length:pages},(_,id)=>({id,refs:[],used:0,key:null}));
    this.free=this.frames.slice().reverse();
    this.cold=new Map();
    this.index=new Map();
    this.pinned=0;
    this.logical=0;
    this.tokens=0;
    this.allocated=0;
    this.replaced=0;
    this.hits=0;
    this.hotHits=0;
  }
  lookup(j){
    const list=[];
    if(this.sharing&&j.group!==null){
      for(let i=0;i<Math.floor(j.prefix/this.size);i++){
        const page=this.index.get(j.group+'/'+i);
        if(!page)break;
        list.push(page);
      }
    }
    return list;
  }
  attach(j,list){
    if(j.table.length||j.ctx)throw Error('Nonempty block table at admission');
    for(const page of list){
      if(page.refs.length)this.hotHits++;
      else{
        if(!this.cold.delete(page.id))throw Error('Missing cold page');
        this.pinned++;this.tokens+=this.size;
      }
      this.hits++;
      page.refs.push(j.id);
      this.logical++;j.table.push(page);j.ctx+=this.size;
    }
  }
  allocate(j){
    let page=this.free.pop();
    if(!page){
      page=this.cold.values().next().value;
      if(!page)throw Error('Allocation beyond capacity');
      this.cold.delete(page.id);
      this.index.delete(page.key);this.replaced++;
    }
    page.used=0;page.key=null;page.refs.push(j.id);
    j.table.push(page);this.pinned++;this.logical++;this.allocated++;
    return page;
  }
  append(j,n){
    while(n>0){
      const page=j.ctx%this.size?j.table.at(-1):this.allocate(j);
      if(page.key!==null||page.refs.length!==1||page.refs[0]!==j.id)throw Error('Write to shared page');
      const amount=Math.min(n,this.size-page.used);
      page.used+=amount;j.ctx+=amount;this.tokens+=amount;n-=amount;
      if(this.sharing&&page.used===this.size&&j.group!==null&&j.ctx<=j.prefix){
        const key=j.group+'/'+(j.table.length-1);
        if(this.index.has(key))throw Error('Duplicate prefix page');
        page.key=key;this.index.set(key,page);
      }
    }
  }
  release(j){
    // Return the deepest prefix block first so the reusable head lasts longer.
    for(let i=j.table.length-1;i>=0;i--){
      const page=j.table[i],idx=page.refs.indexOf(j.id);
      if(idx<0)throw Error('Double release');
      page.refs.splice(idx,1);
      this.logical--;
      if(page.refs.length)continue;
      this.pinned--;this.tokens-=page.used;
      if(page.key!==null&&this.retain)this.cold.set(page.id,page);
      else{
        if(page.key!==null)this.index.delete(page.key);
        page.used=0;page.key=null;this.free.push(page);
      }
    }
    j.table.length=0;j.ctx=0;
  }
  snapshot(){
    return this.frames.map(p=>({used:p.used,key:p.key,refs:[...p.refs]}));
  }
  check(active){
    const expected=this.frames.map(()=>[]),free=new Set(this.free);
    if(free.size!==this.free.length)throw Error('Duplicate free page');
    for(const j of active){
      if(j.table.length!==Math.ceil(j.ctx/this.size))throw Error('Wrong sequence size');
      for(const [k,p] of j.table.entries()){
        if(p!==this.frames[p.id]||p.used!==Math.min(this.size,j.ctx-k*this.size))throw Error('Table mapping');
        if(p.key!==null&&(p.key!==j.group+'/'+k||(k+1)*this.size>j.prefix))throw Error('Wrong prefix');
        expected[p.id].push(j.id);
      }
    }
    let logical=0,live=0,tokens=0,keys=0;
    for(const p of this.frames){
      const cold=this.cold.get(p.id)===p;
      if(Number(cold)+Number(free.has(p))+Number(p.refs.length>0)!==1)throw Error('Page ownership');
      const ids=expected[p.id];
      if(p.refs.length!==ids.length||new Set(p.refs).size!==ids.length||
        !ids.every(id=>p.refs.includes(id)))throw Error('Reference mismatch');
      if(p.key!==null){
        keys++;
        if(this.index.get(p.key)!==p||p.used!==this.size||free.has(p))throw Error('Dangling cache entry');
      }else if(cold||p.refs.length>1)throw Error('Shared private page');
      if(free.has(p)&&p.used)throw Error('Nonempty free page');
      if(p.refs.length){live++;logical+=p.refs.length;tokens+=p.used;}
    }
    if(keys!==this.index.size||live!==this.pinned||logical!==this.logical||tokens!==this.tokens)
      throw Error('Counter drift');
  }
}
