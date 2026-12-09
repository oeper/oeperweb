/* Liquid Glass UI (c) bilalgursen, MIT: https://github.com/bilalgursen/liquid-glass - built from glass-src/, do not edit */
var ro,H,Vo,Qr,Vt,Wo,Yo,qo,bo,Zn,Pn,jo,vo,_o,xo,Zr,to={},no=[],ea=/acit|ex(?:s|g|n|p|$)|rph|grid|ows|mnc|ntw|ine[ch]|zoo|^ord|itera/i,Dn=Array.isArray;function Ft(t,e){for(var n in e)t[n]=e[n];return t}function yo(t){t&&t.parentNode&&t.parentNode.removeChild(t)}function Ot(t,e,n){var a,s,l,c={};for(l in e)l=="key"?a=e[l]:l=="ref"?s=e[l]:c[l]=e[l];if(arguments.length>2&&(c.children=arguments.length>3?ro.call(arguments,2):n),typeof t=="function"&&t.defaultProps!=null)for(l in t.defaultProps)c[l]===void 0&&(c[l]=t.defaultProps[l]);return eo(t,c,a,s,null)}function eo(t,e,n,a,s){var l={type:t,props:e,key:n,ref:a,__k:null,__:null,__b:0,__e:null,__c:null,constructor:void 0,__v:s??++Vo,__i:-1,__u:0};return s==null&&H.vnode!=null&&H.vnode(l),l}function ht(t){return t.children}function yt(t,e){this.props=t,this.context=e}function un(t,e){if(e==null)return t.__?un(t.__,t.__i+1):null;for(var n;e<t.__k.length;e++)if((n=t.__k[e])!=null&&n.__e!=null)return n.__e;return typeof t.type=="function"?un(t):null}function ta(t){if(t.__P&&t.__d){var e=t.__v,n=e.__e,a=[],s=[],l=Ft({},e);l.__v=e.__v+1,H.vnode&&H.vnode(l),wo(t.__P,l,e,t.__n,t.__P.namespaceURI,32&e.__u?[n]:null,a,n??un(e),!!(32&e.__u),s),l.__v=e.__v,l.__.__k[l.__i]=l,er(a,l,s),e.__e=e.__=null,l.__e!=n&&Ko(l)}}function Ko(t){if((t=t.__)!=null&&t.__c!=null)return t.__e=t.__c.base=null,t.__k.some(function(e){if(e!=null&&e.__e!=null)return t.__e=t.__c.base=e.__e}),Ko(t)}function Ho(t){(!t.__d&&(t.__d=!0)&&Vt.push(t)&&!oo.__r++||Wo!=H.debounceRendering)&&((Wo=H.debounceRendering)||Yo)(oo)}function oo(){try{for(var t,e=1;Vt.length;)Vt.length>e&&Vt.sort(qo),t=Vt.shift(),e=Vt.length,ta(t)}finally{Vt.length=oo.__r=0}}function Jo(t,e,n,a,s,l,c,p,_,h,g){var y,u,M,A,F,X,z=a&&a.__k||no,x=e.length;for(_=na(n,e,z,_,x),y=0;y<x;y++)(M=n.__k[y])!=null&&(u=M.__i!=-1&&z[M.__i]||to,M.__i=y,X=wo(t,M,u,s,l,c,p,_,h,g),A=M.__e,M.ref&&u.ref!=M.ref&&(u.ref&&Mo(u.ref,null,M),g.push(M.ref,M.__c||A,M)),F==null&&A!=null&&(F=A),4&M.__u?(_=Qo(M,_,t),u.__e&&(u.__e=null)):typeof M.type=="function"&&X!==void 0?_=X:A&&(_=A.nextSibling),M.__u&=-7);return n.__e=F,_}function na(t,e,n,a,s){var l,c,p,_,h,g=n.length,y=g,u=0;for(t.__k=new Array(s),l=0;l<s;l++)(c=e[l])!=null&&typeof c!="boolean"&&typeof c!="function"?(typeof c=="string"||typeof c=="number"||typeof c=="bigint"||c.constructor==String?c=t.__k[l]=eo(null,c,null,null,null):Dn(c)?c=t.__k[l]=eo(ht,{children:c},null,null,null):c.constructor===void 0&&c.__b>0?c=t.__k[l]=eo(c.type,c.props,c.key,c.ref?c.ref:null,c.__v):t.__k[l]=c,_=l+u,c.__=t,c.__b=t.__b+1,p=null,(h=c.__i=oa(c,n,_,y))!=-1&&(y--,(p=n[h])&&(p.__u|=2)),p==null||p.__v==null?(h==-1&&(s>g?u--:s<g&&u++),typeof c.type!="function"&&(c.__u|=4)):h!=_&&(h==_-1?u--:h==_+1?u++:(h>_?u--:u++,c.__u|=4))):t.__k[l]=null;if(y)for(l=0;l<g;l++)(p=n[l])!=null&&(2&p.__u)==0&&(p.__e==a&&(a=un(p)),nr(p,p));return a}function Qo(t,e,n){var a,s;if(typeof t.type=="function"){for(a=t.__k,s=0;a&&s<a.length;s++)a[s]&&(a[s].__=t,e=Qo(a[s],e,n));return e}t.__e!=e&&(e&&t.type&&!e.parentNode&&(e=un(t)),e=n.insertBefore(t.__e,e||null));do e=e&&e.nextSibling;while(e!=null&&e.nodeType==8);return e}function Fn(t,e){return e=e||[],t==null||typeof t=="boolean"||(Dn(t)?t.some(function(n){Fn(n,e)}):e.push(t)),e}function oa(t,e,n,a){var s,l,c,p=t.key,_=t.type,h=e[n],g=h!=null&&(2&h.__u)==0;if(h===null&&p==null||g&&p==h.key&&_==h.type)return n;if(a>(g?1:0)){for(s=n-1,l=n+1;s>=0||l<e.length;)if((h=e[c=s>=0?s--:l++])!=null&&(2&h.__u)==0&&p==h.key&&_==h.type)return c}return-1}function Xo(t,e,n){e[0]=="-"?t.setProperty(e,n??""):t[e]=n==null?"":typeof n!="number"||ea.test(e)?n:n+"px"}function Qn(t,e,n,a,s){var l,c;e:if(e=="style")if(typeof n=="string")t.style.cssText=n;else{if(typeof a=="string"&&(t.style.cssText=a=""),a)for(e in a)n&&e in n||Xo(t.style,e,"");if(n)for(e in n)a&&n[e]==a[e]||Xo(t.style,e,n[e])}else if(e[0]=="o"&&e[1]=="n")l=e!=(e=e.replace(jo,"$1")),c=e.toLowerCase(),e=c in t||e=="onFocusOut"||e=="onFocusIn"?c.slice(2):e.slice(2),t.l||(t.l={}),t.l[e+l]=n,n?a?n[Pn]=a[Pn]:(n[Pn]=vo,t.addEventListener(e,l?xo:_o,l)):t.removeEventListener(e,l?xo:_o,l);else{if(s=="http://www.w3.org/2000/svg")e=e.replace(/xlink(H|:h)/,"h").replace(/sName$/,"s");else if(e!="width"&&e!="height"&&e!="href"&&e!="list"&&e!="form"&&e!="tabIndex"&&e!="download"&&e!="rowSpan"&&e!="colSpan"&&e!="role"&&e!="popover"&&e in t)try{t[e]=n??"";break e}catch{}typeof n=="function"||(n==null||n===!1&&e[4]!="-"?t.removeAttribute(e):t.setAttribute(e,e=="popover"&&n==1?"":n))}}function $o(t){return function(e){if(this.l){var n=this.l[e.type+t];if(e[Zn]==null)e[Zn]=vo++;else if(e[Zn]<n[Pn])return;return n(H.event?H.event(e):e)}}}function wo(t,e,n,a,s,l,c,p,_,h){var g,y,u,M,A,F,X,z,x,N,ce,T,V,me,ee,ae,pe=e.type;if(e.constructor!==void 0)return null;128&n.__u&&(_=!!(32&n.__u),l=[p=e.__e=n.__e]),(g=H.__b)&&g(e);e:if(typeof pe=="function"){y=c.length;try{if(x=e.props,N=pe.prototype&&pe.prototype.render,ce=(g=pe.contextType)&&a[g.__c],T=g?ce?ce.props.value:g.__:a,n.__c?z=(u=e.__c=n.__c).__=u.__E:(N?e.__c=u=new pe(x,T):(e.__c=u=new yt(x,T),u.constructor=pe,u.render=aa),ce&&ce.sub(u),u.state||(u.state={}),u.__n=a,M=u.__d=!0,u.__h=[],u._sb=[]),N&&u.__s==null&&(u.__s=u.state),N&&pe.getDerivedStateFromProps!=null&&(u.__s==u.state&&(u.__s=Ft({},u.__s)),Ft(u.__s,pe.getDerivedStateFromProps(x,u.__s))),A=u.props,F=u.state,u.__v=e,M)N&&pe.getDerivedStateFromProps==null&&u.componentWillMount!=null&&u.componentWillMount(),N&&u.componentDidMount!=null&&u.__h.push(u.componentDidMount);else{if(N&&pe.getDerivedStateFromProps==null&&x!==A&&u.componentWillReceiveProps!=null&&u.componentWillReceiveProps(x,T),e.__v==n.__v||!u.__e&&u.shouldComponentUpdate!=null&&u.shouldComponentUpdate(x,u.__s,T)===!1){e.__v!=n.__v&&(u.props=x,u.state=u.__s,u.__d=!1),e.__e=n.__e,e.__k=n.__k,e.__k.some(function(fe){fe&&(fe.__=e)}),no.push.apply(u.__h,u._sb),u._sb=[],u.__h.length&&c.push(u),p=un(n);break e}u.componentWillUpdate!=null&&u.componentWillUpdate(x,u.__s,T),N&&u.componentDidUpdate!=null&&u.__h.push(function(){u.componentDidUpdate(A,F,X)})}if(u.context=T,u.props=x,u.__P=t,u.__e=!1,V=H.__r,me=0,N)u.state=u.__s,u.__d=!1,V&&V(e),g=u.render(u.props,u.state,u.context),no.push.apply(u.__h,u._sb),u._sb=[];else do u.__d=!1,V&&V(e),g=u.render(u.props,u.state,u.context),u.state=u.__s;while(u.__d&&++me<25);u.state=u.__s,u.getChildContext!=null&&(a=Ft(Ft({},a),u.getChildContext())),N&&!M&&u.getSnapshotBeforeUpdate!=null&&(X=u.getSnapshotBeforeUpdate(A,F)),ee=g!=null&&g.type===ht&&g.key==null?tr(g.props.children):g,p=Jo(t,Dn(ee)?ee:[ee],e,n,a,s,l,c,p,_,h),u.base=e.__e,e.__u&=-161,u.__h.length&&c.push(u),z&&(u.__E=u.__=null)}catch(fe){if(c.length=y,e.__v=null,_||l!=null){if(fe.then){for(e.__u|=_?160:128;p&&p.nodeType==8&&p.nextSibling;)p=p.nextSibling;l!=null&&(l[l.indexOf(p)]=null),e.__e=p}else if(l!=null)for(ae=l.length;ae--;)yo(l[ae])}else e.__e=n.__e;e.__k==null&&(e.__k=n.__k||[]),fe.then||Zo(e),H.__e(fe,e,n)}}else l==null&&e.__v==n.__v?(e.__k=n.__k,e.__e=n.__e):p=e.__e=ra(n.__e,e,n,a,s,l,c,_,h);return(g=H.diffed)&&g(e),128&e.__u?void 0:p}function Zo(t){t&&(t.__c&&(t.__c.__e=!0),t.__k&&t.__k.some(Zo))}function er(t,e,n){for(var a=0;a<n.length;a++)Mo(n[a],n[++a],n[++a]);H.__c&&H.__c(e,t),t.some(function(s){try{t=s.__h,s.__h=[],t.some(function(l){l.call(s)})}catch(l){H.__e(l,s.__v)}})}function tr(t){return typeof t!="object"||t==null||t.__b>0?t:Dn(t)?t.map(tr):t.constructor!==void 0?null:Ft({},t)}function ra(t,e,n,a,s,l,c,p,_){var h,g,y,u,M,A,F,X=n.props||to,z=e.props,x=e.type;if(x=="svg"?s="http://www.w3.org/2000/svg":x=="math"?s="http://www.w3.org/1998/Math/MathML":s||(s="http://www.w3.org/1999/xhtml"),l!=null){for(h=0;h<l.length;h++)if((M=l[h])&&"setAttribute"in M==!!x&&(x?M.localName==x:M.nodeType==3)){t=M,l[h]=null;break}}if(t==null){if(x==null)return document.createTextNode(z);t=document.createElementNS(s,x,z.is&&z),p&&(H.__m&&H.__m(e,l),p=!1),l=null}if(x==null)X===z||p&&t.data==z||(t.data=z);else{if(l=x=="textarea"&&z.defaultValue!=null?null:l&&ro.call(t.childNodes),!p&&l!=null)for(X={},h=0;h<t.attributes.length;h++)X[(M=t.attributes[h]).name]=M.value;for(h in X)M=X[h],h=="dangerouslySetInnerHTML"?y=M:h=="children"||h in z||h=="value"&&"defaultValue"in z||h=="checked"&&"defaultChecked"in z||Qn(t,h,null,M,s);for(h in z)M=z[h],h=="children"?u=M:h=="dangerouslySetInnerHTML"?g=M:h=="value"?A=M:h=="checked"?F=M:p&&typeof M!="function"||X[h]===M||Qn(t,h,M,X[h],s);if(g)p||y&&(g.__html==y.__html||g.__html==t.innerHTML)||(t.innerHTML=g.__html),e.__k=[];else if(y&&(t.innerHTML=""),Jo(e.type=="template"?t.content:t,Dn(u)?u:[u],e,n,a,x=="foreignObject"?"http://www.w3.org/1999/xhtml":s,l,c,l?l[0]:n.__k&&un(n,0),p,_),l!=null)for(h=l.length;h--;)yo(l[h]);p&&x!="textarea"||(h="value",x=="progress"&&A==null?t.removeAttribute("value"):A!=null&&(A!==t[h]||x=="progress"&&!A||x=="option"&&A!=X[h])&&Qn(t,h,A,X[h],s),h="checked",F!=null&&F!=t[h]&&Qn(t,h,F,X[h],s))}return t}function Mo(t,e,n){try{if(typeof t=="function"){var a=typeof t.__u=="function";a&&t.__u(),a&&e==null||(t.__u=t(e))}else t.current=e}catch(s){H.__e(s,n)}}function nr(t,e,n){var a,s;if(H.unmount&&H.unmount(t),(a=t.ref)&&(a.current&&a.current!=t.__e||Mo(a,null,e)),(a=t.__c)!=null){if(a.componentWillUnmount)try{a.componentWillUnmount()}catch(l){H.__e(l,e)}a.base=a.__P=a.__n=null}if(a=t.__k)for(s=0;s<a.length;s++)a[s]&&nr(a[s],e,n||typeof t.type!="function");n||yo(t.__e),t.__c=t.__=t.__e=void 0}function aa(t,e,n){return this.constructor(t,n)}function ao(t,e,n){var a,s,l,c;e==document&&(e=document.documentElement),H.__&&H.__(t,e),s=(a=typeof n=="function")?null:n&&n.__k||e.__k,l=[],c=[],wo(e,t=(!a&&n||e).__k=Ot(ht,null,[t]),s||to,to,e.namespaceURI,!a&&n?[n]:s?null:e.firstChild?ro.call(e.childNodes):null,l,!a&&n?n:s?s.__e:e.firstChild,a,c),er(l,t,c),t.props.children=null}ro=no.slice,H={__e:function(t,e,n,a){for(var s,l,c;e=e.__;)if((s=e.__c)&&!s.__)try{if((l=s.constructor)&&l.getDerivedStateFromError!=null&&(s.setState(l.getDerivedStateFromError(t)),c=s.__d),s.componentDidCatch!=null&&(s.componentDidCatch(t,a||{}),c=s.__d),c)return s.__E=s}catch(p){t=p}throw t}},Vo=0,Qr=function(t){return t!=null&&t.constructor===void 0},yt.prototype.setState=function(t,e){var n;n=this.__s!=null&&this.__s!=this.state?this.__s:this.__s=Ft({},this.state),typeof t=="function"&&(t=t(Ft({},n),this.props)),t&&Ft(n,t),t!=null&&this.__v&&(e&&this._sb.push(e),Ho(this))},yt.prototype.forceUpdate=function(t){this.__v&&(this.__e=!0,t&&this.__h.push(t),Ho(this))},yt.prototype.render=ht,Vt=[],Yo=typeof Promise=="function"?Promise.prototype.then.bind(Promise.resolve()):setTimeout,qo=function(t,e){return t.__v.__b-e.__v.__b},oo.__r=0,bo=Math.random().toString(8),Zn="__d"+bo,Pn="__a"+bo,jo=/(PointerCapture)$|Capture$/i,vo=0,_o=$o(!1),xo=$o(!0),Zr=0;var On,it,So,or,ko=0,dr=[],Pe=H,rr=Pe.__b,ar=Pe.__r,sr=Pe.diffed,ir=Pe.__c,lr=Pe.unmount,ur=Pe.__;function To(t,e){Pe.__h&&Pe.__h(it,t,ko||e),ko=0;var n=it.__H||(it.__H={__:[],__h:[]});return t>=n.__.length&&n.__.push({}),n.__[t]}function xn(t,e){var n=To(On++,3);!Pe.__s&&Co(n.__H,e)&&(n.__=t,n.u=e,it.__H.__h.push(n))}function io(t,e){var n=To(On++,4);!Pe.__s&&Co(n.__H,e)&&(n.__=t,n.u=e,it.__h.push(n))}function mt(t){return ko=5,fr(function(){return{current:t}},[])}function fr(t,e){var n=To(On++,7);return Co(n.__H,e)&&(n.__=t(),n.__H=e,n.__h=t),n.__}function sa(){for(var t;t=dr.shift();){var e=t.__H;if(t.__P&&e)try{e.__h.some(so),e.__h.some(Eo),e.__h=[]}catch(n){e.__h=[],Pe.__e(n,t.__v)}}}Pe.__b=function(t){it=null,rr&&rr(t)},Pe.__=function(t,e){t&&e.__k&&e.__k.__m&&(t.__m=e.__k.__m),ur&&ur(t,e)},Pe.__r=function(t){ar&&ar(t),On=0;var e=(it=t.__c).__H;e&&(So===it?(e.__h=[],it.__h=[],e.__.some(function(n){n.__N&&(n.__=n.__N),n.u=n.__N=void 0})):(e.__h.some(so),e.__h.some(Eo),e.__h=[],On=0)),So=it},Pe.diffed=function(t){sr&&sr(t);var e=t.__c;e&&e.__H&&(e.__H.__h.length&&(dr.push(e)!==1&&or===Pe.requestAnimationFrame||((or=Pe.requestAnimationFrame)||ia)(sa)),e.__H.__.some(function(n){n.u&&(n.__H=n.u,n.u=void 0)})),So=it=null},Pe.__c=function(t,e){e.some(function(n){try{n.__h.some(so),n.__h=n.__h.filter(function(a){return!a.__||Eo(a)})}catch(a){e.some(function(s){s.__h&&(s.__h=[])}),e=[],Pe.__e(a,n.__v)}}),ir&&ir(t,e)},Pe.unmount=function(t){lr&&lr(t);var e,n=t.__c;n&&n.__H&&(n.__H.__.some(function(a){try{so(a)}catch(s){e=s}}),n.__H=void 0,e&&Pe.__e(e,n.__v))};var cr=typeof requestAnimationFrame=="function";function ia(t){var e,n=function(){clearTimeout(a),cr&&cancelAnimationFrame(e),setTimeout(t)},a=setTimeout(n,35);cr&&(e=requestAnimationFrame(n))}function so(t){var e=it,n=t.__c;typeof n=="function"&&(t.__c=void 0,n()),it=e}function Eo(t){var e=it;t.__c=t.__(),it=e}function Co(t,e){return!t||t.length!==e.length||e.some(function(n,a){return n!==t[a]})}function da(t,e){for(var n in e)t[n]=e[n];return t}function hr(t,e){for(var n in t)if(n!=="__source"&&!(n in e))return!0;for(var a in e)if(a!=="__source"&&t[a]!==e[a])return!0;return!1}function mr(t,e){this.props=t,this.context=e}(mr.prototype=new yt).isPureReactComponent=!0,mr.prototype.shouldComponentUpdate=function(t,e){return hr(this.props,t)||hr(this.state,e)};var pr=H.__b;H.__b=function(t){t.type&&t.type.__f&&t.ref&&(t.props.ref=t.ref,t.ref=null),pr&&pr(t)};var us=typeof Symbol<"u"&&Symbol.for&&Symbol.for("react.forward_ref")||3911;var fa=H.__e;H.__e=function(t,e,n,a){if(t.then){for(var s,l=e;l=l.__;)if((s=l.__c)&&s.__c)return e.__e==null&&(e.__e=n.__e,e.__k=n.__k||[]),s.__c(t,e)}fa(t,e,n,a)};var gr=H.unmount;function wr(t,e,n){return t&&(t.__c&&t.__c.__H&&(t.__c.__H.__.forEach(function(a){typeof a.__c=="function"&&a.__c()}),t.__c.__H=null),(t=da({},t)).__c!=null&&(t.__c.__P===n&&(t.__c.__P=e),t.__c.__e=!0,t.__c=null),t.__k=t.__k&&t.__k.map(function(a){return wr(a,e,n)})),t}function Mr(t,e,n){return t&&n&&(t.__v=null,t.__k=t.__k&&t.__k.map(function(a){return Mr(a,e,n)}),t.__c&&t.__c.__P===e&&(t.__e&&n.appendChild(t.__e),t.__c.__e=!0,t.__c.__P=n)),t}function Ro(){this.__u=0,this.o=null,this.__b=null}function Sr(t){var e=t.__&&t.__.__c;return e&&e.__a&&e.__a(t)}function lo(){this.i=null,this.l=null}H.unmount=function(t){var e=t.__c;e&&(e.__z=!0),e&&e.__R&&e.__R(),e&&32&t.__u&&(t.type=null),gr&&gr(t)},(Ro.prototype=new yt).__c=function(t,e){var n=e.__c,a=this;a.o==null&&(a.o=[]),a.o.push(n);var s=Sr(a.__v),l=!1,c=function(){l||a.__z||(l=!0,n.__R=null,s?s(_):_())};n.__R=c;var p=n.__P;n.__P=null;var _=function(){if(!--a.__u){if(a.state.__a){var h=a.state.__a;a.__v.__k[0]=Mr(h,h.__c.__P,h.__c.__O)}var g;for(a.setState({__a:a.__b=null});g=a.o.pop();)g.__P=p,g.forceUpdate()}};a.__u++||32&e.__u||a.setState({__a:a.__b=a.__v.__k[0]}),t.then(c,c)},Ro.prototype.componentWillUnmount=function(){this.o=[]},Ro.prototype.render=function(t,e){if(this.__b){if(this.__v.__k){var n=document.createElement("div"),a=this.__v.__k[0].__c;this.__v.__k[0]=wr(this.__b,n,a.__O=a.__P)}this.__b=null}var s=e.__a&&Ot(ht,null,t.fallback);return s&&(s.__u&=-33),[Ot(ht,null,e.__a?null:t.children),s]};var br=function(t,e,n){if(++n[1]===n[0]&&t.l.delete(e),t.props.revealOrder&&(t.props.revealOrder[0]!=="t"||!t.l.size))for(n=t.i;n;){for(;n.length>3;)n.pop()();if(n[1]<n[0])break;t.i=n=n[2]}};(lo.prototype=new yt).__a=function(t){var e=this,n=Sr(e.__v),a=e.l.get(t);return a[0]++,function(s){var l=function(){e.props.revealOrder?(a.push(s),br(e,t,a)):s()};n?n(l):l()}},lo.prototype.render=function(t){this.i=null,this.l=new Map;var e=Fn(t.children);t.revealOrder&&t.revealOrder[0]==="b"&&e.reverse();for(var n=e.length;n--;)this.l.set(e[n],this.i=[1,0,this.i]);return t.children},lo.prototype.componentDidUpdate=lo.prototype.componentDidMount=function(){var t=this;this.l.forEach(function(e,n){br(t,n,e)})};var ha=typeof Symbol<"u"&&Symbol.for&&Symbol.for("react.element")||60103,ma=/^(?:accent|alignment|arabic|baseline|cap|clip(?!PathU)|color|dominant|fill|flood|font|glyph(?!R)|horiz|image(!S)|letter|lighting|marker(?!H|W|U)|overline|paint|pointer|shape|stop|strikethrough|stroke|text(?!L)|transform|underline|unicode|units|v|vector|vert|word|writing|x(?!C))[A-Z]/,pa=/^on(Ani|Tra|Tou|BeforeInp|Compo)/,ga=/[A-Z0-9]/g,ba=typeof document<"u",_a=function(t){return(typeof Symbol<"u"&&typeof Symbol()=="symbol"?/fil|che|rad/:/fil|che|ra/).test(t)};yt.prototype.isReactComponent=!0,["componentWillMount","componentWillReceiveProps","componentWillUpdate"].forEach(function(t){Object.defineProperty(yt.prototype,t,{configurable:!0,get:function(){return this["UNSAFE_"+t]},set:function(e){Object.defineProperty(this,t,{configurable:!0,writable:!0,value:e})}})});var _r=H.event;H.event=function(t){return _r&&(t=_r(t)),t.persist=function(){},t.isPropagationStopped=function(){return this.cancelBubble},t.isDefaultPrevented=function(){return this.defaultPrevented},t.nativeEvent=t};var kr,xa={configurable:!0,get:function(){return this.class}},xr=H.vnode;H.vnode=function(t){typeof t.type=="string"&&(function(e){var n=e.props,a=e.type,s={},l=a.indexOf("-")==-1;for(var c in n){var p=n[c];if(!(c==="value"&&"defaultValue"in n&&p==null||ba&&c==="children"&&a==="noscript"||c==="class"||c==="className")){var _=c.toLowerCase();c==="defaultValue"&&"value"in n&&n.value==null?c="value":c==="download"&&p===!0?p="":_==="translate"&&p==="no"?p=!1:_[0]==="o"&&_[1]==="n"?_==="ondoubleclick"?c="ondblclick":_!=="onchange"||a!=="input"&&a!=="textarea"||_a(n.type)?_==="onfocus"?c="onfocusin":_==="onblur"?c="onfocusout":pa.test(c)&&(c=_):_=c="oninput":l&&ma.test(c)?c=c.replace(ga,"-$&").toLowerCase():p===null&&(p=void 0),_==="oninput"&&s[c=_]&&(c="oninputCapture"),s[c]=p}}a=="select"&&(s.multiple&&Array.isArray(s.value)&&(s.value=Fn(n.children).forEach(function(h){h.props.selected=s.value.indexOf(h.props.value)!=-1})),s.defaultValue!=null&&(s.value=Fn(n.children).forEach(function(h){h.props.selected=s.multiple?s.defaultValue.indexOf(h.props.value)!=-1:s.defaultValue==h.props.value}))),n.class&&!n.className?(s.class=n.class,Object.defineProperty(s,"className",xa)):n.className&&(s.class=s.className=n.className),e.props=s})(t),t.$$typeof=ha,xr&&xr(t)};var vr=H.__r;H.__r=function(t){vr&&vr(t),kr=t.__c};var yr=H.diffed;H.diffed=function(t){yr&&yr(t);var e=t.props,n=t.__e;n!=null&&t.type==="textarea"&&"value"in e&&e.value!==n.value&&(n.value=e.value==null?"":e.value),kr=null};var Gn=t=>!!t&&t!=="transparent"&&!/rgba\(.*,\s*0\)$/.test(t)&&!/\/\s*0\)$/.test(t);function Yt(t,e){let n=[],a=0,s=0;for(let l=0;l<t.length;l++){let c=t[l];c==="("?a++:c===")"?a--:c===e&&a===0&&(n.push(t.slice(s,l)),s=l+1)}return n.push(t.slice(s)),n.map(l=>l.trim()).filter(Boolean)}var In=(t,e)=>t.endsWith("%")?e*parseFloat(t)/100:parseFloat(t)||0;function vn(t,e){if(!t)return e/2;let n=/^calc\(([-\d.]+)% ([+-]) ([\d.]+)px\)$/.exec(t);return n?e*Number(n[1])/100+(n[2]==="-"?-1:1)*Number(n[3]):/^-?[\d.]/.test(t)?In(t,e):t==="left"||t==="top"?0:t==="right"||t==="bottom"?e:e/2}function Ao(t,e,n){let[a,s,l,c]=Yt(t," ");return c?[a==="right"?e-vn(s,e):vn(s,e),l==="bottom"?n-vn(c,n):vn(c,n)]:((a==="top"||a==="bottom"||s==="left"||s==="right")&&([a,s]=[s,a]),[vn(a,e),vn(s,n)])}var Er=new WeakMap;function yn(t,e=""){let n=Er.get(t);if(n&&n.key===e)return n.ok;let a=!1;try{let s=document.createElement("canvas");s.width=s.height=1;let l=s.getContext("2d",{willReadFrequently:!0});l&&(l.drawImage(t,0,0,1,1),l.getImageData(0,0,1,1),a=!0)}catch{}return Er.set(t,{key:e,ok:a}),a}var Lo=new WeakMap;function No(t,e){if(t.complete)return t.naturalWidth>0;if(!e)return!1;let n=Lo.get(t);if(!n){let a=n=new Set;Lo.set(t,a),t.addEventListener("load",()=>{Lo.delete(t),a.forEach(s=>s())},{once:!0})}return n.add(e),!1}var va=t=>{try{let e=new URL(t,location.href);return e.protocol==="data:"||e.protocol==="blob:"||e.origin===location.origin}catch{return!1}},uo=new Map;function Pr(t){let e=uo.get(t);return e||(uo.size>200&&uo.clear(),e=new Image,va(t)||(e.crossOrigin="anonymous"),e.decoding="async",e.src=t,uo.set(t,e)),e}function Tr(t,e,n,a,s,l,c){let p=c.objectFit,_=s.w,h=s.h;if(p!=="fill"){let M=Math.min(s.w/n,s.h/a),A=p==="cover"?Math.max(s.w/n,s.h/a):p==="none"?1:p==="scale-down"?Math.min(1,M):M;_=n*A,h=a*A}let[g,y]=Ao(c.objectPosition,s.w-_,s.h-h),u=l>0||_>s.w+.5||h>s.h+.5;u&&(t.save(),t.beginPath(),t.roundRect(s.x,s.y,s.w,s.h,l),t.clip()),t.drawImage(e,s.x+g,s.y+y,_,h),u&&t.restore()}var Cr=new WeakMap,Rr=!1;function ya(t,e,n,a,s,l){if(Rr)return;let c=`${n}|${l}|${Math.round(a.w)}x${Math.round(a.h)}`,p=Cr.get(e);if(!p||p.key!==c){let _=e.cloneNode(!0),h=[e,...e.querySelectorAll("*")],g=[_,..._.querySelectorAll("*")];h.forEach((u,M)=>{let A=getComputedStyle(u),F=g[M];F.removeAttribute("class"),F.style.fill=A.fill,F.style.stroke=A.stroke,F.style.animation="none"}),_.setAttribute("xmlns","http://www.w3.org/2000/svg"),_.setAttribute("width",String(a.w)),_.setAttribute("height",String(a.h)),_.style.color=n;let y=new Image;y.src=`data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(_))}`,p={key:c,image:y},Cr.set(e,p)}No(p.image,s)&&(yn(p.image)?t.drawImage(p.image,a.x,a.y,a.w,a.h):Rr=!0)}function Lr(t,e){let n=[];for(let a of t){let s=Yt(a," "),l=[];for(;s.length&&/^-?[\d.]+(%|px)$/.test(s[s.length-1]);)l.unshift(s.pop());if(!s.length)continue;let c=s.join(" ").replace(/currentcolor/gi,e);l.length||n.push({color:c,at:null,px:!1});for(let p of l)n.push({color:c,at:parseFloat(p),px:p.endsWith("px")})}return n.length>1?n:null}function wa(t,e){let n=/^url\((['"]?)(.*)\1\)$/.exec(t);if(n)return{kind:"url",src:n[2]};let a=/^(repeating-)?(linear|radial)-gradient\(([\s\S]*)\)$/.exec(t);if(!a)return null;let s=!!a[1],l=Yt(a[3],","),c=l[0]??"",p=c.replace(/\bin\s+[\w-]+(\s+\w+\s+hue)?/i,"").trim(),_=p===""&&c!=="";if(a[2]==="linear"){let A=Math.PI,F="",X=_;if(/^to\s/.test(p)){let x=/top/.test(p)?"t":/bottom/.test(p)?"b":"",N=/left/.test(p)?"l":/right/.test(p)?"r":"";x&&N?F=x+N:A={t:0,r:Math.PI/2,b:Math.PI,l:Math.PI*1.5}[x||N]??Math.PI,X=!0}else if(/^-?[\d.]+(deg|grad|rad|turn)$/.test(p)){let x=parseFloat(p);A=p.endsWith("turn")?x*Math.PI*2:p.endsWith("grad")?x*Math.PI/200:p.endsWith("rad")?x:x*Math.PI/180,X=!0}let z=Lr(X?l.slice(1):l,e);return z&&{kind:"linear",repeating:s,stops:z,angle:A,corner:F}}let h=_||/^(circle|ellipse|closest-|farthest-|at\s|-?[\d.]+(px|%))/.test(p),[g="",y="center"]=h?p.split(/\s*\bat\s+/):[],u=g.match(/-?[\d.]+(px|%)/g)??[],M=Lr(h?l.slice(1):l,e);return M&&{kind:"radial",repeating:s,stops:M,circle:/circle/.test(g)||u.length===1,extent:/(closest|farthest)-(side|corner)/.exec(g)?.[0]??"farthest-corner",size:u,at:y}}var co=new Map;function Ma(t){let e=t.backgroundImage,n=/currentcolor/i.test(e)?`${e}|${t.color}`:e,a=co.get(n);return a||(co.size>300&&co.clear(),a=Yt(e,",").map(s=>wa(s,t.color)),co.set(n,a)),a}function Br(t){let e=/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/.exec(t);if(e)return`rgba(${e[1]}, ${e[2]}, ${e[3]}, 0)`;let n=/^([a-z-]+\([^/)]+?)\s*(\/[^)]*)?\)$/.exec(t);return n?`${n[1]} / 0)`:t}function Ar(t,e,n,a=1){let s=t.map(g=>g.at===null?null:g.px?g.at/Math.max(e,1e-6):g.at/100);s[0]===null&&(s[0]=0),s[s.length-1]===null&&(s[s.length-1]=1);for(let g=1;g<s.length;g++){if(s[g]===null){let y=g;for(;s[y]===null;)y++;let u=s[g-1],M=Math.max(s[y],u);for(let A=g;A<y;A++)s[A]=u+(M-u)*(A-g+1)/(y-g+1)}s[g]=Math.max(s[g],s[g-1])}let l=[];t.forEach((g,y)=>{let u=s[y],M=t[y-1],A=t[y+1],F=!Gn(g.color),X=F&&!!M&&Gn(M.color),z=F&&!!A&&Gn(A.color);X&&l.push([u,Br(M.color)]),z&&l.push([u,Br(A.color)]),!X&&!z&&l.push([u,g.color])});let c=l[0][0],p=l[l.length-1][0],_=p-c;if(n&&_>1e-4){let g=Math.floor(-c/_),y=Math.ceil((a-c)/_)-g;if(y>200)return null;let u=l;l=[];for(let M=g;M<g+y;M++)for(let[A,F]of u)l.push([A+M*_,F]);c+=g*_,p=c+y*_}let h=Math.max(p-c,.02/Math.max(e,1e-6));return{from:c,to:c+h,stops:l.map(([g,y])=>[Math.min(1,Math.max(0,(g-c)/h)),y])}}function Sa(t,e,n,a){if(e.kind==="linear"){let A=e.angle;if(e.corner){let V=Math.atan2(a,n);A={tr:V,br:Math.PI-V,bl:Math.PI+V,tl:-V}[e.corner]??V}let F=Math.sin(A),X=Math.cos(A),z=Math.abs(n*F)+Math.abs(a*X),x=Ar(e.stops,z,e.repeating);if(!x)return;let N=V=>n/2+F*z*(V-.5),ce=V=>a/2-X*z*(V-.5),T=t.createLinearGradient(N(x.from),ce(x.from),N(x.to),ce(x.to));for(let[V,me]of x.stops)T.addColorStop(V,me);t.fillStyle=T,t.fillRect(0,0,n,a);return}let[s,l]=Ao(e.at,n,a),c=[Math.abs(s),Math.abs(n-s)],p=[Math.abs(l),Math.abs(a-l)],_=e.extent.startsWith("closest")?Math.min:Math.max,h=_(...c),g=_(...p);if(e.size.length?(h=In(e.size[0],n),g=e.size[1]?In(e.size[1],a):h):e.circle?h=g=e.extent.endsWith("corner")?Math.hypot(h,g):_(h,g):e.extent.endsWith("corner")&&(h*=Math.SQRT2,g*=Math.SQRT2),h<.01||g<.01)return;let y=Ar(e.stops,h,e.repeating,Math.hypot(Math.max(...c)/h,Math.max(...p)/g));if(!y)return;let u=Math.max(0,h*y.from),M=t.createRadialGradient(0,0,u,0,0,Math.max(h*y.to,u+.001));for(let[A,F]of y.stops)M.addColorStop(A,F);t.save(),t.translate(s,l),t.scale(1,g/h),t.fillStyle=M,t.fillRect(-s,-l*h/g,n,a*h/g),t.restore()}function ka(t,e,n,a,s){let l=Ma(e),c=Yt(e.backgroundSize,","),p=Yt(e.backgroundPosition,","),_=Yt(e.backgroundRepeat,",");for(let h=l.length-1;h>=0;h--){let g=l[h];if(!g)continue;let y=null,u=n.w,M=n.h;if(g.kind==="url"){if(y=Pr(g.src),!No(y,s)||!yn(y))continue;u=y.naturalWidth,M=y.naturalHeight}let A=c[h%c.length]??"auto";if(A==="cover"||A==="contain"){let $=(A==="cover"?Math.max:Math.min)(n.w/u,n.h/M);u*=$,M*=$}else{let[$="auto",C="auto"]=Yt(A," "),te=u/M;$!=="auto"&&(u=In($,n.w)),C!=="auto"&&(M=In(C,n.h)),y&&$!=="auto"&&C==="auto"&&(M=u/te),y&&$==="auto"&&C!=="auto"&&(u=M*te)}if(!(u>=.5&&M>=.5))continue;let[F,X]=Ao(p[h%p.length]??"0% 0%",n.w-u,n.h-M),z=_[h%_.length]??"repeat",[x,N=x]=z.split(" "),ce=z!=="repeat-y"&&x!=="no-repeat",T=z!=="repeat-x"&&N!=="no-repeat",V=n.x+F,me=n.y+X,ee=ce?Math.floor((a.x-V)/u):0,ae=ce?Math.floor((a.x+a.w-V-.01)/u):0,pe=T?Math.floor((a.y-me)/M):0,fe=T?Math.floor((a.y+a.h-me-.01)/M):0;if(!((ae-ee+1)*(fe-pe+1)>400))try{for(let $=pe;$<=fe;$++)for(let C=ee;C<=ae;C++)t.save(),t.translate(V+C*u,me+$*M),y?t.drawImage(y,0,0,u,M):Sa(t,g,u,M),t.restore()}catch{t.restore()}}}function Ea(t,e,n,a,s,l,c,p){let _=e.textContent??"",h=_.replace(/\s+/g," ").trim();if(!h)return;p.selectNodeContents(e);let g=[...p.getClientRects()].filter(N=>N.width>.5);if(!g.some(c))return;let y=n.textTransform;y==="uppercase"?h=h.toLocaleUpperCase(l):y==="lowercase"?h=h.toLocaleLowerCase(l):y==="capitalize"&&(h=h.replace(/(^|\s)(\S)/g,(N,ce,T)=>ce+T.toUpperCase()));let u=n.direction==="rtl";t.font=`${n.fontStyle} ${n.fontWeight} ${n.fontSize} ${n.fontFamily}`,"letterSpacing"in t&&(t.letterSpacing=n.letterSpacing==="normal"?"0px":n.letterSpacing),t.direction=u?"rtl":"ltr",t.textAlign="left",t.fillStyle=n.color,t.textBaseline="alphabetic";let M=t.measureText("Hg\u0130\u015F"),A=M.fontBoundingBoxAscent,F=M.fontBoundingBoxDescent,X=t.measureText(" ").width,z=h.split(" "),x=0;g.forEach((N,ce)=>{let T="";if(ce===g.length-1)T=z.slice(x).join(" ");else for(;x<z.length;){let ee=T?`${T} ${z[x]}`:z[x];if(T&&t.measureText(ee).width>N.width+1)break;T=ee,x++}if(!T||!c(N))return;let V=ce===0&&!u&&/^\s/.test(_)&&N.width-t.measureText(T).width>X*.5?X:0,me=N.top-s+(N.height-(A+F))/2+A;t.fillText(T,N.left-a+V,me)})}var Lt;function Ta(t,e,n,a){let s=t.getTransform(),l=s.a,c=s.d,p=Math.max(0,Math.floor(e.x*l+s.e)),_=Math.max(0,Math.floor(e.y*c+s.f)),h=Math.min(t.canvas.width,Math.ceil((e.x+e.w)*l+s.e))-p,g=Math.min(t.canvas.height,Math.ceil((e.y+e.h)*c+s.f))-_;if(h<1||g<1)return;let y=Math.ceil(a*l*3);Lt??(Lt=document.createElement("canvas")),Lt.width=h+2*y,Lt.height=g+2*y;let u=Lt.getContext("2d");u&&(u.imageSmoothingEnabled=!1,u.drawImage(t.canvas,p,_,h,g,y,y,h,g),u.drawImage(Lt,y,y,1,g,0,y,y,g),u.drawImage(Lt,y+h-1,y,1,g,y+h,y,y,g),u.drawImage(Lt,0,y,h+2*y,1,0,0,h+2*y,y),u.drawImage(Lt,0,y+g-1,h+2*y,1,0,y+g,h+2*y,y),t.save(),t.beginPath(),t.roundRect(e.x,e.y,e.w,e.h,n),t.clip(),t.setTransform(1,0,0,1,0,0),t.globalAlpha=1,t.clearRect(p,_,h,g),t.filter=`blur(${a*l}px)`,t.drawImage(Lt,p-y,_-y),t.restore())}function Ca(t,e){let n=t.position!=="static",a=(n||e)&&t.zIndex!=="auto"&&parseInt(t.zIndex,10)||0;return a?[a<0?0:3,a]:[n||t.opacity!=="1"||t.transform!=="none"||t.filter!=="none"||t.isolation==="isolate"||(t.backdropFilter||"none")!=="none"?2:1,0]}function Ra(t,e){if(!t||t==="none")return null;let n=/^path\((?:[a-z-]+\s*,\s*)?["'](.*)["']\)$/s.exec(t);if(n){let F=new Path2D;return F.addPath(new Path2D(n[1]),new DOMMatrix().translate(e.x,e.y)),F}let a=/^inset\((.*)\)$/s.exec(t);if(!a)return null;let[s,l=""]=a[1].split(/\s+round\s+/),c=(F,X)=>F.endsWith("%")?parseFloat(F)/100*X:parseFloat(F)||0,p=s.trim().split(/\s+/),_=c(p[0],e.h),h=c(p[1]??p[0],e.w),g=c(p[2]??p[0],e.h),y=c(p[3]??p[1]??p[0],e.w),u=Math.max(0,e.w-y-h),M=Math.max(0,e.h-_-g),A=new Path2D;return A.roundRect(e.x+y,e.y+_,u,M,Math.min(l?c(l.trim().split(/\s+/)[0],Math.min(u,M)):0,u/2,M/2)),A}var Nr=t=>t.width<=0||t.height<=0||t.width<=1&&t.height<=1,Bo;function La(t){if(Bo?.of===t)return Bo.is;let e;try{e=Intl.getCanonicalLocales(t)[0]}catch{}return Bo={of:t,is:e},e}function Po(t,e,n){let{origin:a,region:s,pinnedIn:l,skip:c,onStale:p,cacheKey:_=document.documentElement.className,found:h}=n,g=a.left,y=a.top,u=[],M=x=>!s||x.right>s.left&&x.left<s.right&&x.bottom>s.top&&x.top<s.bottom,A=La(document.documentElement.lang),F=document.createRange(),X=(x,N,ce=!1,T=getComputedStyle(x),V)=>{if(c?.(x)||T.display==="none"||T.visibility==="hidden")return;let me=N*Number(T.opacity);if(me<.01)return;if(!ce&&x!==e&&(T.position==="fixed"||T.position==="sticky")){u.push({element:x,opacity:N}),h?.pinned.push(x);return}let ee=()=>{let $=/flex|grid/.test(T.display),C=[];for(let te of x.childNodes){if(!(te instanceof Element)){C.push({node:te,childStyle:null,layer:1,z:0});continue}let ne=getComputedStyle(te),De;if(ne.position!=="fixed"&&ne.position!=="sticky"&&ne.display!=="contents"&&(De=te.getBoundingClientRect(),Nr(De)||!M(De)))continue;let[K,q]=Ca(ne,$);C.push({node:te,childStyle:ne,layer:K,z:q,rect:De})}C.sort((te,ne)=>te.layer-ne.layer||te.z-ne.z);for(let{node:te,childStyle:ne,rect:De}of C)ne?X(te,me,!1,ne,De):te.nodeType===Node.TEXT_NODE&&(t.globalAlpha=me,Ea(t,te,T,g,y,A,M,F))};if(T.display==="contents"){ee();return}let ae=V??x.getBoundingClientRect();if(Nr(ae)||!M(ae))return;if(h){if(ce)h.touched=!0;else if(!h.loose){let $=x.style;h.loose=T.animationName!=="none"||T.backgroundImage!=="none"&&T.backgroundAttachment.includes("fixed")||!!$&&!!($.transform||$.translate||$.rotate||$.scale)}}let pe={x:ae.left-g,y:ae.top-y,w:ae.width,h:ae.height},fe=Ra(T.clipPath,pe);fe&&(t.save(),t.clip(fe));try{z(x,T,ae,pe,me,ee)}finally{fe&&t.restore()}},z=(x,N,ce,T,V,me)=>{let ee=Math.min(parseFloat(N.borderTopLeftRadius)||0,ce.width/2,ce.height/2),ae=/blur\(([\d.]+)px\)/.exec(N.backdropFilter);ae&&Ta(t,T,ee,Number(ae[1])),t.globalAlpha=V;let pe=N.backgroundClip!=="text";if(pe&&Gn(N.backgroundColor)&&(t.beginPath(),t.roundRect(T.x,T.y,T.w,T.h,ee),t.fillStyle=N.backgroundColor,t.fill()),pe&&N.backgroundImage!=="none"){let C={...T};s&&(C.x=Math.max(T.x,s.left-g),C.y=Math.max(T.y,s.top-y),C.w=Math.min(T.x+T.w,s.right-g)-C.x,C.h=Math.min(T.y+T.h,s.bottom-y)-C.y);let te=N.backgroundAttachment.includes("fixed")?{x:-g,y:-y,w:innerWidth,h:innerHeight}:T;t.save(),t.beginPath(),t.roundRect(T.x,T.y,T.w,T.h,ee),t.clip(),ka(t,N,te,C,p),t.restore()}let fe=parseFloat(N.borderTopWidth)||0;if(fe>0&&N.borderTopStyle!=="none"&&Gn(N.borderTopColor)&&(t.beginPath(),t.roundRect(T.x+fe/2,T.y+fe/2,T.w-fe,T.h-fe,Math.max(0,ee-fe/2)),t.lineWidth=fe,t.strokeStyle=N.borderTopColor,t.setLineDash(N.borderTopStyle==="dashed"?[4,3]:[]),t.stroke(),t.setLineDash([])),x instanceof SVGSVGElement){ya(t,x,N.color,T,p,_);return}if(x instanceof HTMLCanvasElement){x.width&&x.height&&yn(x)&&t.drawImage(x,T.x,T.y,T.w,T.h);return}if(x instanceof HTMLImageElement){let C=x.currentSrc||x.src;if(!C)return;let te=x.complete&&x.naturalWidth&&yn(x,C)?x:Pr(C);No(te,p)&&yn(te,C)&&Tr(t,te,te.naturalWidth,te.naturalHeight,T,ee,N);return}if(x instanceof HTMLVideoElement){x.readyState>=2&&x.videoWidth&&yn(x,x.currentSrc)&&Tr(t,x,x.videoWidth,x.videoHeight,T,ee,N);return}let $=x!==e&&N.overflow!=="visible"&&x!==document.body&&x!==document.documentElement;$&&(t.save(),t.beginPath(),t.roundRect(T.x,T.y,T.w,T.h,ee),t.clip()),me(),$&&t.restore()};X(e,1);for(let x=0;x<u.length;x++){if(l){let N=u[x].element.getBoundingClientRect();if(!(N.right>l.left&&N.left<l.right&&N.bottom>l.top&&N.top<l.bottom))continue}X(u[x].element,u[x].opacity,!0)}t.globalAlpha=1}function Dr(t,e,n,a,s){Po(t,e,{...s,origin:n,region:{left:n.left-a,top:n.top-a,right:n.left+n.width+a,bottom:n.top+n.height+a}})}function pt(t,e,{omega:n,zeta:a},s){let l=t.x-e;if(a>.9995){let _=t.v+n*l,h=Math.exp(-n*s);t.x=e+(l+_*s)*h,t.v=(t.v-n*_*s)*h}else{let _=n*Math.sqrt(1-a*a),h=(t.v+a*n*l)/_,g=Math.exp(-a*n*s),y=Math.cos(_*s),u=Math.sin(_*s),M=(l*y+h*u)*g;t.x=e+M,t.v=g*_*(h*y-l*u)-a*n*M}let c=Math.max(1,Math.abs(e)),p=Math.abs(t.x-e)<5e-4*c&&Math.abs(t.v)<.005*c;return p&&(t.x=e,t.v=0),!p}var zn={amount:3.55,stack:3,select:.45,selectReach:1.6,selectSpread:1.2,selectLeave:.5,reach:1.65,spread:3,hold:.2,riseSpeed:60,fadeSpeed:5.5,spreadSpeed:5,cover:.9,coverUntil:.1,coverFadeSpeed:10,halo:.35},re={line:1,band:.7,depth:.58,fall:1,soft:1,gain:1.8,dim:.65,under:.08,underFull:.24,reach:.55,reachMin:24,reachMax:96,near:.25,mid:.35,far:.4,bounce:.6,tint:1},Fo={...zn,reach:.7,spread:.7,riseSpeed:24,coverUntil:.5},Ba={hold:.05,riseSpeed:90,fadeSpeed:11,spreadSpeed:10},Fr={...zn,stack:3.5,hold:.5},ms={...Fo,stack:Fr.stack,hold:Fr.hold},Ze={on:!0,strength:.3,strengthDark:.16,press:1,size:.9,sizeMin:36,sizeMax:180,rise:.24,riseBounce:.2,fade:.42},Mt={press:{omega:16,zeta:.6},hoverX:{omega:17,zeta:.42},hoverY:{omega:12,zeta:.34},dropletOut:{omega:5,zeta:.72},dropletIn:{omega:13,zeta:.7},budBody:{omega:9,zeta:.6},budOut:{omega:10.8,zeta:.75},budIn:{omega:31.46,zeta:1},slide:{omega:14,zeta:.75},drag:{omega:40,zeta:.999}},de={on:!0,smallUntil:72,smallReach:4,smallReachPerPx:.15,reach:3,reachPerPx:.04,reachMax:10,resistance:.55,follow:.18,followPerPx:5e-4,release:.5,releaseBounce:.42,stretch:.5,stretchPerSpeed:7e-5,stretchPerDrift:5e-5,smallStretchMax:.2,stretchMax:.12,driftIn:12,driftOut:10},Bt={on:!0,reach:1.2,reachMin:2,reachMax:6,light:.07,lightFade:1};function Oo(t){return Bt.on?Math.min(Math.max(Bt.reach*t,Bt.reachMin),Math.max(Bt.reachMin,Bt.reachMax)):0}var St={wait:.117,lead:.05,stagger:.02,from:.5,seed:.35,grown:.55,grownStep:.05,overshoot:.06,softness:.26},Do=new WeakSet;var Ir=`[data-glass-tempo=quick]{--glass-swap-time:.25s;--glass-swap-ease:cubic-bezier(0.23,1,0.32,1);--glass-letter-time:.25s;--glass-letter-ease:cubic-bezier(0.23,1,0.32,1)}
[data-glass-tempo=default]{--glass-swap-time:.38s;--glass-swap-ease:cubic-bezier(.2,.8,.2,1);--glass-letter-time:.4s;--glass-letter-ease:ease-out}`;function Or(t,e,n=.55){return e>0?Math.sign(t)*e*(1-1/(Math.abs(t)*n/e+1)):0}var Ve=(t,e,n)=>t+(e-t)*n,I=(t,e=0,n=1)=>Math.max(e,Math.min(n,t)),wt=(t,e,n)=>{let a=I((n-t)/(e-t));return a*a*(3-2*a)},cn=(t,e,n)=>[Ve(t[0],e[0],n),Ve(t[1],e[1],n),Ve(t[2],e[2],n)],zr=t=>`rgb(${Math.round(t[0]*255)} ${Math.round(t[1]*255)} ${Math.round(t[2]*255)})`,Aa=t=>!!t&&t!=="transparent"&&!/rgba\(.*,\s*0\)$/.test(t)&&!/\/\s*0\)$/.test(t);function Ur(t){for(let e=t;e;e=e.parentElement){let n=getComputedStyle(e).backgroundColor;if(Aa(n))return n}return getComputedStyle(document.documentElement).colorScheme.includes("dark")?"black":"white"}var wn=120,Gr=["uDrops[0]","uDrops[1]","uDrops[2]","uDrops[3]"],Na=`#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }
`,Pa=`#version 300 es
precision highp float;
uniform vec2 uSize, uCenter, uHalf, uLightDir;
uniform float uUnit, uDevicePx, uRadius, uBevel, uBodyX, uBand, uFieldRadius;
// The body's four corners, where they differ (GlassLens.corners): top left, top right, bottom
// right, bottom left. uCorners is their radius, uFieldCorners the radius the bend follows at each
// (as uRadius and uFieldRadius, which all four equal on every other glass).
uniform vec4 uCorners, uFieldCorners;
uniform vec3 uDrop;
// More droplets (GlassLens.droplets), four at most: centre, radius, bridge softness.
uniform vec4 uDrops[4];
uniform float uDropCount;
uniform vec4 uBlob;
uniform vec2 uBlobShape, uBlobNeck, uBlobFade;
uniform float uRim, uCaustic, uInner, uTopRefl, uTopBase, uRimWidth, uFresnel;
uniform float uShadow, uShadowSoft, uShadowOffset, uShadowFlush;
uniform float uLightMix, uEdgeClear;
uniform vec3 uSurface, uColor, uBorder;
uniform float uBorderWidth, uBorderAlpha;
// An outline (GlassLens.outline): its colour and opacity, and its width.
uniform vec4 uOutline;
uniform float uOutlineWidth;
uniform sampler2D uBack, uFront;
uniform float uTextured, uRefract, uMag, uDisp, uBlurCenter, uBlurEdge, uBlurShift, uFrost, uFrostBlur, uFrostMix;
uniform float uFrostEdge, uSaturation, uBendCurve, uEdgeBand;
uniform vec2 uRadial;
uniform vec4 uBezel;
uniform float uBezelShine;
uniform vec4 uGlow;
uniform vec2 uGlowHalo;
uniform float uGlowBlob;
uniform vec4 uLight;
uniform vec4 uBlobMat;
uniform vec4 uBlobLine;
uniform vec4 uBlobLook;
// The frost of large glass, worked out beforehand at a fraction of the size (FROST_PASS in the
// engine). uFrostPass.x: 0 = no such picture, the frost is worked out here as ever; 1 = this draw
// is that picture; 2 = this draw reads it. Then how many pixels one of its texels covers each
// way, and 1 / (that x the picture's size), to find a pixel in it.
uniform sampler2D uFrostPic;
uniform vec4 uFrostPass;
// How many halvings smaller the picture of the page was painted (BACK_SKIP in the engine): its
// mip levels are read that many lower.
uniform float uBackSkip;
uniform float uCssPx;
uniform sampler2D uAround;
uniform vec4 uAroundBox;
uniform float uAroundScale, uReach;
uniform vec4 uMirror, uSeen;
uniform vec2 uBounce;
uniform float uFall, uSoft;
uniform vec2 uUnder;
// The glass this one melts into (COHESION), up to four, in this glass's design units. uNear: centre
// (from the lens centre) and half size. uNearShape: corner radius, the radius its bend follows (as
// uFieldRadius), the bridge's softness, bevel. What the two share across the bridge: uNearTint
// (tint colour and how much of it covers clear glass, or the colour of tinted glass), uNearLine
// (rim line colour and opacity), uNearLook (bend, 1 = clear, rim line width, cursor light angle),
// uNearShade (shadow, its softness and offset, its design unit in this glass's), uNearMirror (as
// uMirror.z, uReach and uSoft, and how much it mirrors, \xD7 this glass's) and the light of a press,
// uNearGlow and uNearLight (as uGlow and uLight).
// uNearPair: 1 = that glass's canvas lies over this one's; how joined the two are (0 = apart, 1 =
// the bridge between them has some body: the light of a press on either fills both).
uniform float uNearCount;
uniform vec4 uNear[4], uNearShape[4], uNearTint[4], uNearLine[4], uNearLook[4], uNearShade[4], uNearMirror[4], uNearGlow[4], uNearLight[4];
uniform vec2 uNearPair[4];
// How far the light of a press runs into the glass it reaches before it has faded (\xD7 its half height).
uniform float uNearFade;
out vec4 outColor;

// design units -> texture uv (textures are uploaded flipped: top row at v = 1)
vec2 toUv(vec2 d) {
  vec2 q = d * uUnit;
  return clamp(vec2(q.x / uSize.x, 1.0 - q.y / uSize.y), vec2(0.0005), vec2(0.9995));
}
vec3 backdrop(vec2 st, float lod) {
  vec4 c = textureLod(uBack, st, max(lod - uBackSkip, 0.0));
  return c.rgb + (1.0 - c.a) * uSurface;
}
// What surrounds the glass (GlassLens.reflection), at a point of the canvas in design units and
// blurred over spread. Where the picture is empty, or there is none, it is the surface colour.
vec3 around(vec2 d, float spread) {
  vec2 st = clamp((d - uAroundBox.xy) / uAroundBox.zw, vec2(0.002), vec2(0.998));
  vec4 c = textureLod(uAround, vec2(st.x, 1.0 - st.y), log2(max(spread * uAroundScale, 1.0)));
  return c.rgb + (1.0 - c.a) * uSurface;
}
// Frosted glass: the backdrop under a gaussian blur of deviation sigma (design units),
// gathered from 32 taps on a golden-angle spiral out to 2.5 deviations. Each tap reads a
// mip about as wide as the gap between taps, so the frost stays smooth while the backdrop moves.
vec3 frosted(vec2 p, float sigma) {
  float lod = max(log2(sigma * 0.8 * uUnit) - 0.5, 0.0);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < 32; i++) {
    float f = float(i) + 0.5;
    float r = sqrt(f / 32.0) * 2.5 * sigma;
    float a = f * 2.39996323;
    float w = exp(-0.5 * r * r / (sigma * sigma));
    sum += backdrop(toUv(p + r * vec2(cos(a), sin(a))), lod) * w;
    total += w;
  }
  return sum / total;
}
// The sharp bend: the backdrop at p pushed by bend, its colours split slightly.
vec3 bent(vec2 p, vec2 bend, float split, float lod) {
  return vec3(
    backdrop(toUv(p + bend * (1.0 + split)), lod).r,
    backdrop(toUv(p + bend), lod).g,
    backdrop(toUv(p + bend * (1.0 - split)), lod).b);
}
float roundRect(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
// The body: a rounded box with a radius of its own in each corner. (The four distances agree
// where the quadrants meet: away from a corner, a rounded box does not depend on its radius.)
float bodyRect(vec2 p, vec4 r) {
  return roundRect(p, uHalf, p.x < 0.0 ? (p.y < 0.0 ? r.x : r.w) : (p.y < 0.0 ? r.y : r.z));
}
float melt(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (a - b) / k, 0.0, 1.0);
  return mix(a, b, h) - k * h * (1.0 - h);
}
// The glass shape: a pill body, smoothly unioned with a separating droplet.
float bodyShape(vec2 p) {
  float body = bodyRect(p - vec2(uBodyX, 0.0), uCorners);
  if (uDrop.y > 0.0) {
    float d = length(p - vec2(uDrop.x, 0.0)) - uDrop.y;
    float k = max(uDrop.z, 1e-3);
    float h = clamp(0.5 + 0.5 * (d - body) / k, 0.0, 1.0);
    body = mix(d, body, h) - k * h * (1.0 - h);
  }
  // A row of droplets: each melts into the body and the droplets before it, so they leave as a chain.
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uDropCount) break;
    body = melt(length(p - uDrops[i].xy) - uDrops[i].z, body, max(uDrops[i].w, 1e-3));
  }
  return body;
}
// ...and with the optional second box (uBlobShape.y = its bridge softness, 0 = none).
float blobSoft(vec2 p) {
  float k = uBlobShape.y;
  if (uBlobNeck.y > 0.0) {
    float n = (p.x - uBlobNeck.x) / uBlobNeck.y;
    // A peaked falloff: as the softness drops, the bridge thins into a thread before it breaks.
    k *= exp(0.2 - sqrt(n * n + 0.04));
  }
  // On a small body the bridge belongs to the side that faces the second box: towards the far
  // edge the softness fades out (uBlobFade: how much, and how far in), or it raises a ridge there.
  if (uBlobFade.x > 0.0) {
    float back = smoothstep(-uHalf.y, -uHalf.y + 2.0 * uHalf.y * max(uBlobFade.y, 0.01), p.y * sign(uBlob.y));
    k *= mix(1.0, back, uBlobFade.x);
  }
  return max(k, 1e-3);
}
// The glass's own shape: the body, its droplet and its blob.
float selfShape(vec2 p) {
  float s = bodyShape(p);
  if (uBlobShape.y <= 0.0) return s;
  return melt(roundRect(p - uBlob.xy, uBlob.zw, uBlobShape.x), s, blobSoft(p));
}
// A glass this one melts into (COHESION): a rounded box.
float nearBox(int i, vec2 p) {
  return roundRect(p - uNear[i].xy, uNear[i].zw, uNearShape[i].x);
}
// The shape: its own, melted into every glass within reach.
float shape(vec2 p) {
  float s = selfShape(p);
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uNearCount) break;
    s = melt(nearBox(i, p), s, max(uNearShape[i].z, 1e-3));
  }
  return s;
}
// What casts the drop shadow: the body alone once a blob has a glass of its own.
float caster(vec2 p) {
  return uBlobShape.y > 0.0 && uBlobLine.z > 0.5 ? bodyShape(p) : shape(p);
}
// The body with corners at least as round as the bend is deep (see uBand in main).
float field(vec2 p) {
  float f = bodyRect(p - vec2(uBodyX, 0.0), uFieldCorners);
  if (uBlobShape.y > 0.0) f = melt(roundRect(p - uBlob.xy, uBlob.zw, uBlobShape.x), f, blobSoft(p));
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uNearCount) break;
    f = melt(roundRect(p - uNear[i].xy, uNear[i].zw, uNearShape[i].y), f, max(uNearShape[i].z, 1e-3));
  }
  return f;
}
// The reference darkens linear colour; on sRGB values the same factor is k^(1/2.2).
float dim(float k) { return pow(clamp(k, 0.0, 1.0), 1.0 / 2.2); }
vec3 dim(vec3 k) { return pow(clamp(k, 0.0, 1.0), vec3(1.0 / 2.2)); }
float height(vec2 p, float bevel) {
  float t = pow(clamp(-shape(p) / bevel, 0.0, 1.0), 1.0 / 1.4);
  return sqrt(1.0 - (1.0 - t) * (1.0 - t));
}
// Radial bend (the SVG card's): towards the centre, strongest at the rim, fading over the
// half size. uRadial is the full bend per axis (design units); uEdgeBand / 0.35 = bendDepth.
float radialRatio(float d) {
  return clamp(1.0 - abs(d) / (min(uHalf.x, uHalf.y) * uEdgeBand / 0.35), 0.0, 1.0);
}
// d = shape(q): the caller has it already.
vec2 radialBend(vec2 q, float d) {
  vec2 c = q - vec2(uBodyX, 0.0);
  float k = pow(radialRatio(d), uBendCurve) * smoothstep(1.5 * uCssPx, -0.5 * uCssPx, d);
  return -c / max(length(c), 1e-4) * k * uRadial;
}
// Frost after the bend: every tap is bent on its own, and taps outside the glass are left
// out (the SVG filter saw nothing beyond the card), so the rim keeps its colour.
vec3 frostedRadial(vec2 q, float dq, float sigma) {
  float lod = max(log2(sigma * 0.8 * uUnit) - 0.5, 0.0);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < 32; i++) {
    float f = float(i) + 0.5;
    float r = sqrt(f / 32.0) * 2.5 * sigma;
    float a = f * 2.39996323;
    vec2 t = q + r * vec2(cos(a), sin(a));
    // One shape per tap: it masks the tap and bends it.
    float dt = shape(t);
    float w = exp(-0.5 * r * r / (sigma * sigma)) * step(dt, 0.0);
    sum += backdrop(toUv(uCenter + t + radialBend(t, dt)), lod) * w;
    total += w;
  }
  return total > 1e-4 ? sum / total : backdrop(toUv(uCenter + q + radialBend(q, dq)), lod);
}
// How much of the frost this deep in the glass is read from the picture (0 = worked out here).
// Within four of the picture's texels of the rim it is worked out in full: it changes too fast
// there for a smaller picture. The picture fades in over the inner half of that band.
float frostDeep(float d) {
  if (uFrostPass.x < 1.5) return 0.0;
  float band = 4.0 * uFrostPass.y * uDevicePx;
  return 1.0 - smoothstep(-band, -0.5 * band, d);
}
vec3 frostPicture() {
  return texture(uFrostPic, gl_FragCoord.xy * uFrostPass.zw).rgb;
}

void main() {
  // The frost's own pass draws one texel for every uFrostPass.y pixels each way, and a little
  // past the rim, so that a pixel on the rim finds its neighbours in the picture.
  bool pre = uFrostPass.x > 0.5 && uFrostPass.x < 1.5;
  vec2 fc = pre ? gl_FragCoord.xy * uFrostPass.y : gl_FragCoord.xy;
  float frostReach = pre ? 1.0 + 2.0 * uFrostPass.y * uDevicePx : 1.0;
  vec2 px = vec2(fc.x, uSize.y - fc.y);
  vec2 local = px / uUnit - uCenter;
  float dist = shape(local);

  // Melted into other glass (COHESION), both canvases draw one body: each its own side of the line
  // where the two glasses are as near (side: how much nearer the nearest neighbour is here). What
  // the look depends on is shared across the bridge: a neighbour takes r / (1 + \u03A3 r) of it, none
  // deep in this glass, half on that line, all of it deep in its own glass. Both canvases work out
  // the same values on the line, so it does not show. Without neighbours, each is this glass's own.
  float side = -1.0;
  float share = 1.0;
  float mine = dist;
  float nearTotal = 1.0;
  float nearT[4] = float[4](0.0, 0.0, 0.0, 0.0);
  float nearD[4] = float[4](0.0, 0.0, 0.0, 0.0);
  float scale = 1.0;
  float bevel = uBevel;
  float refract = uRefract;
  float blurShift = uBlurShift;
  float shadowAmount = uShadow;
  float shadowSoft = uShadowSoft;
  float shadowOffset = uShadowOffset;
  float ny = local.y / uHalf.y;
  float nx = (local.x - uBodyX) / uHalf.x;
  float ly = local.y;
  vec2 lightDir = uLightDir;
  vec3 lineColor = uBorder;
  float lineAlpha = step(1e-4, uBorderWidth) * uBorderAlpha;
  float lineWidth = uBorderWidth;
  vec3 mirrorShape = vec3(uMirror.z, uReach, uSoft);
  float glowNear = 0.0;
  float lightNear = 0.0;
  float ownLight = 1.0;
  if (uNearCount > 0.0) {
    mine = selfShape(local);
    float nearest = 1e9;
    float sumScale = 1.0;
    float sumBevel = uBevel;
    float sumRefract = uRefract;
    vec3 sumShadow = vec3(uShadow, uShadowSoft, uShadowOffset);
    vec3 sumPlace = vec3(ny, nx, ly);
    vec2 sumDir = uLightDir;
    vec3 sumLine = uBorder * lineAlpha;
    float sumAlpha = lineAlpha;
    float sumWidth = uBorderWidth * lineAlpha;
    vec3 sumMirror = mirrorShape;
    float apartAll = 0.0;
    float glowJoined = 0.0;
    float lightJoined = 0.0;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uNearCount) break;
      float d = nearBox(i, local);
      nearD[i] = d;
      nearest = min(nearest, d);
      // How far this point has gone over to the neighbour: 0 to 1 across the bridge's softness.
      float t = clamp(0.5 + (mine - d) / max(uNearShape[i].z, 1e-3), 0.0, 1.0);
      nearT[i] = t;
      float r = t / max(1.0 - t, 1e-4);
      nearTotal += r;
      vec4 n = uNear[i];
      sumScale += r * uNearShade[i].w;
      sumBevel += r * uNearShape[i].w;
      sumRefract += r * uNearLook[i].x;
      sumShadow += r * uNearShade[i].xyz;
      sumPlace += r * vec3((local.y - n.y) / n.w, (local.x - n.x) / n.z, local.y - n.y);
      sumDir += r * vec2(cos(uNearLook[i].w), sin(uNearLook[i].w));
      float a = uNearLine[i].w;
      sumLine += r * a * uNearLine[i].rgb;
      sumAlpha += r * a;
      sumWidth += r * a * uNearLook[i].z;
      sumMirror += r * uNearMirror[i].xyz;
      // The light of a press on either glass: shared like the rest while they are apart, and all of
      // it everywhere once they are joined, so it runs on through the whole body.
      // ...fading as it goes deeper into this glass from the line between them, as a reflection would.
      float join = uNearPair[i].y * exp(-max(d - mine, 0.0) / max(uHalf.y * uNearFade, 0.5));
      float apart = r * (1.0 - join);
      apartAll += apart;
      vec2 gd = (local - uNearGlow[i].xy) / max(uNearGlow[i].z, 1.0);
      float glow = uNearGlow[i].w * exp(-dot(gd, gd));
      float light = uNearLight[i].w * max(1.0 - length(local - uNearLight[i].xy) / max(uNearLight[i].z, 1e-3), 0.0);
      glowNear += apart * glow;
      lightNear += apart * light;
      glowJoined += join * glow;
      lightJoined += join * light;
    }
    side = mine - nearest;
    share = clamp(0.5 - side / (4.0 * uDevicePx), 0.0, 1.0);
    // Lengths built into the look (in design units) follow the shared design unit.
    scale = sumScale / nearTotal;
    bevel = sumBevel / nearTotal;
    refract = sumRefract / nearTotal;
    blurShift = uBlurShift + log2(max(scale, 1e-3));
    shadowAmount = sumShadow.x / nearTotal;
    shadowSoft = sumShadow.y / nearTotal;
    shadowOffset = sumShadow.z / nearTotal;
    ny = sumPlace.x / nearTotal;
    nx = sumPlace.y / nearTotal;
    ly = sumPlace.z / nearTotal;
    if (dot(sumDir, sumDir) > 1e-6) lightDir = normalize(sumDir);
    lineAlpha = sumAlpha / nearTotal;
    if (sumAlpha > 1e-4) {
      lineColor = sumLine / sumAlpha;
      lineWidth = sumWidth / sumAlpha;
    }
    mirrorShape = sumMirror / nearTotal;
    glowNear = glowNear / nearTotal + glowJoined;
    lightNear = lightNear / nearTotal + lightJoined;
    ownLight = 1.0 - apartAll / nearTotal;
  }

  // Drop shadow: tight + ambient, kept near the glass, faded before the canvas edge.
  float vFade = smoothstep(-0.1, 0.9, ny) * 0.92 + 0.08;
  // (uShadowFlush: the shadow is whole from the edge on, with no lighter band between it and the glass.)
  float outside = mix(smoothstep(-4.0 * scale, 14.0 * scale, dist), 1.0, uShadowFlush);
  float near = 1.0 - smoothstep(-6.0 * scale, shadowSoft, caster(local - vec2(0.0, shadowOffset)));
  float far = 1.0 - smoothstep(-10.0 * scale, shadowSoft * 1.5, caster(local - vec2(0.0, shadowOffset * 1.6)));
  float border = min(min(px.x, px.y), min(uSize.x - px.x, uSize.y - px.y));
  float sh = clamp((near + far) * shadowAmount * vFade * outside, 0.0, 0.85) * smoothstep(0.0, 14.0, border);
  vec4 outsideCol = vec4(0.0, 0.0, 0.0, 1.0 - dim(1.0 - sh));

  // Glow (see below): its strength here. It stays inside the glass unless a halo is asked for
  // (uGlowHalo: 1 = around the body, 2 = around the blob; and how much).
  float glowAt = 0.0;
  if (uGlow.w > 0.0) {
    vec2 gd = (local - uGlow.xy) / max(uGlow.z, 1.0);
    glowAt = uGlow.w * exp(-dot(gd, gd));
    if (uGlowHalo.x > 0.5) {
      // Past that edge it brightens the page the same way: the page's own colour at its
      // brightest, laid over just thick enough to lift the surface colour to L^(1 / (1 + halo)).
      float edgeDist = uGlowHalo.x > 1.5 ? roundRect(local - uBlob.xy, uBlob.zw, uBlobShape.x) : bodyRect(local - vec2(uBodyX, 0.0), uCorners);
      float halo = glowAt * uGlowHalo.y * exp(-max(edgeDist, 0.0) / 28.0) * smoothstep(0.0, 14.0, border);
      float pageL = max(dot(uSurface, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
      float pageMax = max(max(uSurface.r, uSurface.g), uSurface.b);
      float cover = clamp((pow(pageL, 1.0 / (1.0 + halo)) / pageL - 1.0) * pageMax / max(1.0 - pageMax, 1e-3), 0.0, 1.0);
      outsideCol = vec4(uSurface / max(pageMax, 1e-3) * cover, cover + outsideCol.a * (1.0 - cover));
    }
  }

  // Outside the glass the shadow (and the halo) is the whole pixel: about half of every canvas
  // stops here, before the bevel, the bend and the light are worked out.
  float aa = max(fwidth(dist), 1e-4);
  float mask = 1.0 - smoothstep(-aa, aa, dist);
  // Past the line, the neighbour's own canvas draws the body: here only this glass's share of the
  // shadow the two cast together. Along the line the two canvases cross-fade over a few px: the
  // one beneath draws its glass a little past the line, and the one above fades in over it, so
  // what little the two pictures differ by (each blurs its own picture of the page) does not show
  // as a line. cover: how much of the glass this canvas draws here.
  float cover = 1.0;
  if (uNearCount > 0.0) {
    outsideCol *= share;
    float fade = 4.0 * uCssPx;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uNearCount) break;
      float s = mine - nearD[i];
      if (uNearPair[i].x > 0.5) cover *= step(s, fade + 2.0 * uDevicePx);
      else cover *= smoothstep(fade, -fade, s);
    }
    if (cover <= 0.0 && !pre) {
      outColor = outsideCol * (1.0 - mask);
      return;
    }
  }
  if (mask <= 0.0 && !pre) {
    outColor = outsideCol;
    return;
  }

  // The lighting belongs to the body. A melted blob takes none of it (no reflection, inner
  // shading, rim light or caustic): its face stays flat, and the light fades out where it begins.
  float lit = 1.0;
  if (uBlobShape.y > 0.0) lit = 1.0 - smoothstep(-2.0, 8.0, bodyRect(local - vec2(uBodyX, 0.0), uCorners));
  // A blob with a glass of its own: its tint, frost and bend take over where the light leaves.
  float own = (1.0 - lit) * uBlobLine.z;
  float frostCover = mix(uFrost, uBlobMat.x, own);
  float frostBlur = mix(uFrostBlur, uBlobMat.y, own);
  float bendCurve = mix(uBendCurve, uBlobMat.z, own);
  float edgeBand = mix(uEdgeBand, uBlobMat.w, own);

  // Surface normal from the bevel height field.
  float e = 1.25 * scale;
  float h = height(local, bevel);
  vec2 grad = vec2(height(local + vec2(e, 0.0), bevel) - h, height(local + vec2(0.0, e), bevel) - h) / e;
  vec3 normal = normalize(vec3(-grad * 42.0 * scale, 1.0));
  float depth = clamp(1.0 - h, 0.0, 1.0);
  float edge = 1.0 - smoothstep(0.0, bevel * edgeBand, -dist);
  vec2 dir = normalize(vec2(shape(local + vec2(e, 0.0)) - dist, shape(local + vec2(0.0, e)) - dist) + 1e-6);

  vec3 glass;
  if (uTextured > 0.5 && uBezel.x > 0.0) {
    // Bezel bend (Glisse's optics, MIT). uBezel: the bevel's width, the pull at the very edge
    // (design units), the zoom, and how far apart the colours are read along the pull.
    // The way in from the rim turns smoothly round each corner: that of a shape whose corners
    // are at least as round as the bevel is wide (the field; see uFieldRadius).
    float fd = field(local);
    vec2 way = normalize(vec2(field(local + vec2(e, 0.0)) - fd, field(local + vec2(0.0, e)) - fd) + 1e-6);
    float x = clamp(-dist / uBezel.x, 0.0, 1.0);
    float pull = uBezel.y * (1.0 - sqrt((2.0 - x) * x));
    vec2 middle = uCenter + vec2(uBodyX, 0.0);
    vec2 base = middle + (local - vec2(uBodyX, 0.0)) / uBezel.z - way * pull;
    vec2 spread = way * pull * uBezel.w;
    // (Read apart by under a fifth of a device px, the colours are one reading.)
    bool split = dot(spread, spread) * uUnit * uUnit >= 0.04;
    if (frostBlur > 0.0 && dist < frostReach) {
      // Frosted: each colour gathers its own patch, where the weight of its readings lies.
      // (Deep in large glass it is read from the frost's own picture, as on every other bend.)
      float deep = frostDeep(dist);
      vec3 frost = deep > 0.0 ? frostPicture() : vec3(0.0);
      if (deep < 1.0) {
        vec3 here = split
          ? vec3(frosted(base + spread * 0.7778, frostBlur).r, frosted(base, frostBlur).g, frosted(base - spread * 0.7778, frostBlur).b)
          : frosted(base, frostBlur);
        frost = mix(here, frost, deep);
      }
      if (pre) {
        outColor = vec4(frost, 1.0);
        return;
      }
      glass = frost;
    } else if (split) {
      // Seven readings along the bend: red weighted to the far end, blue to the near, green
      // between, each as soft as the readings are apart, so the colours run into each other.
      float wide = max(log2(max(length(spread) * uUnit / 3.0, 1.0)), 0.0);
      vec3 a = backdrop(toUv(base + spread), wide);
      vec3 b = backdrop(toUv(base + spread * 0.6667), wide);
      vec3 c = backdrop(toUv(base + spread * 0.3333), wide);
      vec3 d = backdrop(toUv(base), wide);
      vec3 f = backdrop(toUv(base - spread * 0.3333), wide);
      vec3 g = backdrop(toUv(base - spread * 0.6667), wide);
      vec3 k = backdrop(toUv(base - spread), wide);
      glass = vec3(
        (a.r + b.r * 0.6667 + c.r * 0.3333) * 0.5,
        (b.g * 0.3333 + c.g * 0.6667 + d.g + f.g * 0.6667 + g.g * 0.3333) / 3.0,
        (f.b * 0.3333 + g.b * 0.6667 + k.b) * 0.5);
    } else {
      glass = backdrop(toUv(base), 0.0);
    }
    if (uSaturation != 1.0) glass = max(mix(vec3(dot(glass, vec3(0.2126, 0.7152, 0.0722))), glass, uSaturation), 0.0);
  } else if (uTextured > 0.5 && (uRadial.x > 0.0 || uRadial.y > 0.0)) {
    // Radial bend, then frost: the old SVG card's rim.
    float ratio = radialRatio(dist);
    float sharpLod = max(uBlurShift, 0.0);
    if (uFrostBlur > 0.0 && dist < frostReach) {
      float deep = frostDeep(dist);
      vec3 frost = deep > 0.0 ? frostPicture() : vec3(0.0);
      if (deep < 1.0) frost = mix(frostedRadial(local, dist, uFrostBlur * mix(1.0, uFrostEdge, pow(ratio, 1.3))), frost, deep);
      if (pre) {
        outColor = vec4(frost, 1.0);
        return;
      }
      glass = uFrostMix < 1.0 ? mix(bent(uCenter + local, radialBend(local, dist), uDisp * 0.35, sharpLod), frost, uFrostMix) : frost;
    } else {
      glass = bent(uCenter + local, radialBend(local, dist), uDisp * 0.35, sharpLod);
    }
    if (uSaturation != 1.0) glass = max(mix(vec3(dot(glass, vec3(0.2126, 0.7152, 0.0722))), glass, uSaturation), 0.0);
  } else if (uTextured > 0.5) {
    // Refraction: magnify the middle, bend inwards at the rim, split colours slightly.
    // A lens with square corners (uBand > 0) bends deeper than its corner radius. The
    // bend then follows a shape whose corners are at least that round: on the real
    // shape its direction would break along the diagonals. Mask and light keep the real shape.
    float bendEdge = edge;
    vec2 bendDir = dir;
    if (uBand > 0.0) {
      float fd = field(local);
      bendDir = normalize(vec2(field(local + vec2(e, 0.0)) - fd, field(local + vec2(0.0, e)) - fd) + 1e-6);
      bendEdge = 1.0 - smoothstep(0.0, uBand, -fd);
    }
    vec2 magnified = local / (uMag * h + 1.0);
    vec2 bend = -bendDir * refract * pow(bendEdge, bendCurve);
    float split = uDisp * 0.35 * (1.0 - own);
    float lod = max(mix(uBlurCenter, uBlurEdge, pow(bendEdge, 1.3)) + blurShift, 0.0);
    vec2 at = uCenter + magnified;
    if (frostBlur > 0.0 && dist < frostReach) {
      // Frosted (inside the glass only: outside, nothing of it shows). The frost hides the
      // colour split, so one bent point is enough; uFrostMix lets the sharp bend show through.
      float deep = frostDeep(dist);
      vec3 frost = deep > 0.0 ? frostPicture() : vec3(0.0);
      if (deep < 1.0) frost = mix(frosted(at + bend, frostBlur * mix(1.0, uFrostEdge, pow(bendEdge, 1.3))), frost, deep);
      if (pre) {
        outColor = vec4(frost, 1.0);
        return;
      }
      glass = uFrostMix < 1.0 ? mix(bent(at, bend, split, lod), frost, uFrostMix) : frost;
    } else {
      glass = bent(at, bend, split, lod);
    }
    // Vibrancy: what shows through, more (or less) saturated; a blob's own glass has its own.
    float vivid = mix(uSaturation, uBlobLook.w, own);
    if (vivid != 1.0) glass = max(mix(vec3(dot(glass, vec3(0.2126, 0.7152, 0.0722))), glass, vivid), 0.0);
  } else {
    // Tinted glass: its own colour in the middle, thinning towards the rim.
    glass = mix(uSurface, uColor, 1.0 - edge * uEdgeClear);
  }

  // (The frost's own pass ends here: where there is no frost, its picture is empty.)
  if (pre) {
    outColor = vec4(0.0);
    return;
  }

  // Top reflection.
  float top = ((1.0 - smoothstep(-0.05, 0.75, ny)) * (1.0 - nx * 0.12) * uTopRefl * 0.6 + uTopBase) * lit;
  vec3 topDim = dim(1.0 - vec3(1.0, 1.0, 0.72) * top);
  glass *= topDim;
  vec3 seenThrough = glass;

  // Frosted resting state: a still lens is the flat highlight colour.
  glass = mix(glass, mix(uColor, uBlobLook.rgb, own), frostCover * step(0.5, uTextured));
  // Melted into a neighbour (COHESION), the glass turns into that one's tint or colour across the
  // bridge. Clear glass beside tinted turns all the way by the line, for the tinted side cannot
  // draw what lies behind: that one keeps its own look, and the clear side meets it there.
  float mirrorShare = 1.0;
  if (uNearCount > 0.0) {
    vec3 sumLook = glass;
    float sumW = 1.0;
    float sumMirrors = 1.0;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uNearCount) break;
      bool clearNear = uNearLook[i].y > 0.5;
      float t = clearNear == (uTextured > 0.5) ? nearT[i] : (clearNear ? 0.0 : min(1.0, 2.0 * nearT[i]));
      float w = t / max(1.0 - t, 1e-4);
      vec3 look = clearNear ? mix(seenThrough, uNearTint[i].rgb, uNearTint[i].a) : mix(uSurface, uNearTint[i].rgb, 1.0 - edge * uEdgeClear) * topDim;
      sumLook += w * look;
      sumW += w;
      sumMirrors += w * uNearMirror[i].w;
    }
    glass = sumLook / sumW;
    // What it mirrors is shared the same way: towards tinted glass, which mirrors nothing, it fades
    // out. Each canvas mirrors its own picture of the surroundings, so the mirror fades out across
    // the bridge too, to nothing on the line: the middle of one body mirrors nothing anyway.
    mirrorShare = sumMirrors / sumW;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uNearCount) break;
      mirrorShare *= 1.0 - 4.0 * nearT[i] * (1.0 - nearT[i]);
    }
  }

  // Inner shading: just inside the rim, a wide band on the left, a deep ring.
  float up = clamp(-dir.y, 0.0, 1.0);
  float right = clamp(dir.x, 0.0, 1.0);
  float left = clamp(-dir.x, 0.0, 1.0);
  float down = clamp(dir.y, 0.0, 1.0);
  float inner = uInner * lit;
  float innerBand = smoothstep(bevel * -0.19, bevel * -0.024, dist);
  glass *= dim(1.0 - innerBand * (up + left * 0.6 + right * 0.3 + down * 0.15) * inner * 2.2);
  float deepBand = smoothstep(bevel * -0.73, bevel * -0.13, dist);
  glass *= dim(1.0 - deepBand * left * inner * 2.0);
  float hx = (dist + bevel * 0.45) / (bevel * 0.26);
  float ring = exp(-hx * hx);
  glass *= dim(1.0 - ring * (right * 0.9 + up * 0.5 + left * 0.4 + down * 0.3) * inner * 1.5);

  // Rim light + fresnel; leans a little towards the cursor when there is one.
  float fresnel = pow(clamp(1.0 - normal.z, 0.0, 1.0), 6.0);
  float rimW = max(uDevicePx * 1.1, scale) * uRimWidth;
  float rimLine = 1.0 - smoothstep(0.0, rimW * 1.6, abs(dist + rimW * 1.8));
  float fall = exp(-(ly / (30.0 * scale)) * (ly / (30.0 * scale)));
  float studio = right * right * fall * 0.9 + down * down * 0.2 + left * left * 0.55;
  float lightCos = dot(dir, lightDir);
  float facing = clamp(lightCos, 0.0, 1.0);
  float away = clamp(-lightCos, 0.0, 1.0);
  float aimed = facing * facing * 0.9 + away * away * 0.55;
  float lean = uLightMix * 0.4;
  float rimDir = mix(studio, aimed, lean);
  float front = mix(right, facing, lean);
  float back = mix(left, away, lean);
  // What this point of the glass mirrors. The bevel is a curved mirror: its very edge looks far
  // out, the way the rim faces there, and the look shortens with depth, down to nothing at the
  // band's inner end (uMirror.z). So a neighbour's picture is squeezed into the rim, deepest
  // where it is nearest and thinner as the rim turns away from it: a crescent on a round glass,
  // on a pill a band that tapers round the ends. Each point gathers a soft patch of the
  // surroundings (uSoft wide) at three places along its look, so the picture has no hard edge.
  // What the glass lies on is gathered the same way on the rim's inner side, as far in as the
  // look goes out (no further than the glass's shorter half): the mirror shows what differs from
  // that, so a picture the glass lies on is not taken for a neighbour. It counts once it differs
  // from the page's surface by more than a neighbour's colour can reach in through those soft
  // patches (uUnder: from where, and where in full): on a plain page it is the surface itself.
  float into = clamp(-dist / mirrorShape.x, 0.0, 1.0);
  float look = mirrorShape.y * (1.0 - into);
  vec2 rimAt = uCenter + local - dir * dist;
  vec2 across = vec2(-dir.y, dir.x) * mirrorShape.z * 0.7;
  bool mirrors = uMirror.x + uMirror.y > 0.0 && into < 1.0;
  float inside = min(uHalf.x, uHalf.y);
  vec3 seen = vec3(0.0);
  vec3 under = mirrors ? vec3(0.0) : uSurface;
  for (int i = 0; i < 3; i++) {
    float ahead = look * (0.4 + 0.3 * float(i));
    vec2 at = rimAt + dir * ahead;
    seen += (around(at, mirrorShape.z) * 0.4 + around(at + across, mirrorShape.z) * 0.3 + around(at - across, mirrorShape.z) * 0.3) * uSeen[i];
    if (mirrors) {
      vec2 below = rimAt - dir * min(ahead, inside);
      under += (around(below, mirrorShape.z) * 0.4 + around(below + across, mirrorShape.z) * 0.3 + around(below - across, mirrorShape.z) * 0.3) * uSeen[i];
    }
  }
  vec3 lies = abs(under - uSurface);
  under = mix(uSurface, under, smoothstep(uUnder.x, uUnder.y, max(max(lies.r, lies.g), lies.b)));
  // The light is white where it lands; the far side and the bottom are lit by what bounces back
  // from the surroundings, and take their colour (white from anything dark or grey).
  float seenMax = max(max(seen.r, seen.g), seen.b);
  vec3 bounce = mix(vec3(1.0), seen / max(seenMax, 1e-3), smoothstep(0.08, 0.5, seenMax) * uBounce.y);
  vec3 rimCol = mix(vec3(1.0), bounce, down * 0.6);
  rimCol = mix(rimCol, bounce * uBounce.x, back * 0.85);
  glass += rimCol * (rimLine * rimDir * uRim + fresnel * front * uFresnel * step(0.001, uRim)) * lit;

  // Reflection: the rim mirrors what differs from what the glass lies on (the page's surface, or
  // the picture under it). A neighbour of another colour shows on the rim that faces it; a darker
  // one dims it a little. What lies under the glass itself shows through it and is mirrored
  // nowhere: the tint covers the glass to its edge.
  // (uMirror: on the line, in the band inside it, that band's depth, the dimming. uSeen.w: the gain.)
  // much: how far what is seen differs from what is under; hue: that difference at full strength.
  vec3 differs = (seen - under) * uSeen.w;
  float much = max(max(abs(differs.r), abs(differs.g)), abs(differs.b));
  vec3 hue = differs / max(much, 1e-4);
  much = min(much, 1.0);
  // On the rim it is the rim light's own line, no thicker; the band begins inside that line.
  float band = pow(1.0 - into, uFall) * uMirror.y * smoothstep(0.0, rimW * 1.8, -dist);
  float mirror = min(lit * max(rimLine * uMirror.x, band), 1.0) * much * mirrorShare;
  // What it lacks of the colour under the glass is taken out of the glass; then the glass is
  // lifted towards the neighbour's colour: dark glass mirrors it on any page.
  glass *= 1.0 - max(-hue, 0.0) * mirror * uMirror.w;
  glass += max(clamp(under + hue, 0.0, 1.0) - glass, 0.0) * mirror;

  // Glow: light let in at one point, fading smoothly with distance. It brightens whatever glass
  // is near, evenly from the middle to the rim, a melted blob included (the halo is above),
  // unless the light is kept to the body (uGlowBlob: how much of it the blob takes).
  // Melted, the light of a press on a neighbour runs on into this side of the bridge.
  float glassL = max(dot(glass, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
  float glowHere = glowAt * mix(uGlowBlob, 1.0, lit);
  if (uNearCount > 0.0) glowHere = glowHere * ownLight + glowNear;
  glass *= pow(glassL, 1.0 / (1.0 + glowHere)) / glassL;

  // Pointer light (LIGHT): white laid over the glass, strongest where the press landed and falling
  // off evenly to nothing at its radius. (uLight: its centre, its radius, how white.)
  float white = uLight.w > 0.0 ? uLight.w * max(1.0 - length(local - uLight.xy) / max(uLight.z, 1e-3), 0.0) : 0.0;
  if (uNearCount > 0.0) white = white * ownLight + lightNear;
  if (white > 0.0) glass = mix(glass, vec3(1.0), min(white, 1.0));

  // Caustic: warm light gathering inside the bottom edge.
  glass += vec3(1.0, 0.92, 0.86) * smoothstep(0.72, 0.98, depth) * down * uCaustic * lit;

  // Bordered body (outline buttons): a flat line just inside the edge.
  glass = mix(glass, lineColor, smoothstep(-lineWidth - aa, -lineWidth + aa, dist) * lineAlpha);
  // An outline on the very edge, over that line: what is left of the line shows just inside it.
  if (uOutlineWidth > 0.0) glass = mix(glass, uOutline.rgb, smoothstep(-uOutlineWidth - aa, -uOutlineWidth + aa, dist) * uOutline.a);
  // The light on a bezel's rim (Glisse's, as iOS draws it): a line brightest at the very edge
  // and gone 1.22px in, slightly bowed. A light from the upper left lights the left side and the
  // top, its echo the right side and the bottom; it fades out over the corners between and is a
  // little wider on the two it faces.
  if (uBezelShine > 0.0) {
    float toLight = abs(dir.x + dir.y);
    float along = max(-dist, 0.0) / (1.22 * uCssPx * sqrt(max(1.0, toLight)));
    if (along < 1.0) glass = mix(glass, vec3(1.0), uBezelShine * pow(min(1.0, toLight), 1.5) * (1.0 - pow(along, 1.5)));
  }
  // ...and the line of a blob with its own glass, in its own shade.
  glass = mix(glass, vec3(uBlobLine.w), smoothstep(-uBlobLine.x - aa, -uBlobLine.x + aa, dist) * uBlobLine.y * own);
  vec4 col = mix(outsideCol, vec4(clamp(glass, 0.0, 1.0), 1.0), mask * cover);
  // Front layer (selected labels) sits on the frosted pill and fades as the lens clears.
  vec4 fg = texture(uFront, gl_FragCoord.xy / uSize) * mask * cover * uFrost * step(0.5, uTextured);
  outColor = fg + col * (1.0 - fg.a);
}
`;function Da(){let t=document.createElement("canvas"),e=t.getContext("webgl2",{alpha:!0,premultipliedAlpha:!0,antialias:!1});if(!e)return null;let n=(o,r)=>{let m=e.createShader(o);return m?(e.shaderSource(m,r),e.compileShader(m),m):null},a=n(e.VERTEX_SHADER,Na),s=n(e.FRAGMENT_SHADER,Pa),l=e.createProgram();if(!a||!s||!l)return null;if(e.attachShader(l,a),e.attachShader(l,s),e.linkProgram(l),!e.getProgramParameter(l,e.LINK_STATUS)){for(let o of[a,s])e.getShaderParameter(o,e.COMPILE_STATUS)||console.warn("[liquid-glass] shader failed to compile",e.getShaderInfoLog(o));return null}e.useProgram(l),e.bindBuffer(e.ARRAY_BUFFER,e.createBuffer()),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),e.STATIC_DRAW);let c=e.getAttribLocation(l,"a");e.enableVertexAttribArray(c),e.vertexAttribPointer(c,2,e.FLOAT,!1,0,0);let p=()=>{let o=document.createElement("canvas");return{canvas:o,ctx:o.getContext("2d")}},_=o=>{e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.CLAMP_TO_EDGE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,o?e.LINEAR_MIPMAP_LINEAR:e.LINEAR)},h=o=>{let r=e.createTexture();return e.bindTexture(e.TEXTURE_2D,r),e.texImage2D(e.TEXTURE_2D,0,e.RGBA,1,1,0,e.RGBA,e.UNSIGNED_BYTE,new Uint8Array(4)),_(o),o&&e.generateMipmap(e.TEXTURE_2D),r},g=p(),y=(o,r,m,d)=>{let i=r.width,f=r.height;if(!o.tex||o.w!==i||o.h!==f?(o.tex&&e.deleteTexture(o.tex),o.tex=e.createTexture(),e.bindTexture(e.TEXTURE_2D,o.tex),_(m),e.texStorage2D(e.TEXTURE_2D,m?Math.floor(Math.log2(Math.max(i,f)))+1:1,e.RGBA8,i,f),o.w=i,o.h=f,d=null):e.bindTexture(e.TEXTURE_2D,o.tex),d&&g.ctx){let b=Math.min(i,Math.max(g.canvas.width,d.w)),S=Math.min(f,Math.max(g.canvas.height,d.h));(g.canvas.width!==b||g.canvas.height!==S)&&(g.canvas.width=b,g.canvas.height=S),d={x:Math.min(d.x,i-b),y:Math.min(d.y,f-S),w:b,h:S};let w=g.ctx;w.globalCompositeOperation="copy",w.imageSmoothingEnabled=!1,w.drawImage(r,d.x,d.y,d.w,d.h,0,0,d.w,d.h),e.texSubImage2D(e.TEXTURE_2D,0,d.x,f-d.y-d.h,e.RGBA,e.UNSIGNED_BYTE,g.canvas)}else d=null,e.texSubImage2D(e.TEXTURE_2D,0,0,0,e.RGBA,e.UNSIGNED_BYTE,r);return m&&e.generateMipmap(e.TEXTURE_2D),d??null},u=p(),M=p();if(!u.ctx||!M.ctx)return null;let A=12,F=new Map,X=0,z=(o,r)=>{let m=p();return m.canvas.width=o,m.canvas.height=r,m},x=(o,r,m,d)=>{let i=`${o}x${r}|${m}x${d}`,f=F.get(i);if(!f){if(F.size>=A){let b="",S=1/0;for(let[L,v]of F)v.used<S&&([b,S]=[L,v.used]);let w=F.get(b);for(let L of w?[w.back,w.front]:[])L&&(L.canvas.width=L.canvas.height=0);F.delete(b)}F.set(i,f={back:z(o,r),front:null,used:0})}return m&&!f.front&&(f.front=z(m,d)),f.used=++X,f},N={most:2},ce=(o,r)=>{let m=o.refraction;if(!m||o.blob?.material||I(m.blurMix??1)<1)return 0;let d=Math.max(0,m.blur??0)*Math.min(1,Math.max(.05,o.tune?.frostEdge??1))*r;return d>0?I(Math.floor(Math.log2(d*.8)-.5),0,N.most):0},T=new Map,V=p();if(!V.ctx)return null;let me=[],ee=new Map,ae=.5,pe=400,fe=2e3,$=!1,C=!1,te={back:h(!0),front:h(!1)};e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,te.front),e.activeTexture(e.TEXTURE0);let ne=120;e.pixelStorei(e.UNPACK_FLIP_Y_WEBGL,!0),e.pixelStorei(e.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!0),e.uniform1i(e.getUniformLocation(l,"uBack"),0),e.uniform1i(e.getUniformLocation(l,"uFront"),1),e.uniform1i(e.getUniformLocation(l,"uAround"),2);let De={area:15e4,sigma:5,texel:2.5,most:3};e.uniform1i(e.getUniformLocation(l,"uFrostPic"),3);let K=e.getUniformLocation(l,"uFrostPass"),q=0,oe={tex:null,fbo:null,w:0,h:0,broken:!1},Gt=(o,r)=>{if(oe.broken)return!1;if(oe.tex&&oe.w>=o&&oe.h>=r)return!0;let m=Math.max(oe.w,o),d=Math.max(oe.h,r);return oe.tex&&e.deleteTexture(oe.tex),oe.tex=e.createTexture(),e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,oe.tex),_(!1),e.texStorage2D(e.TEXTURE_2D,1,e.RGBA8,m,d),oe.fbo??(oe.fbo=e.createFramebuffer()),e.bindFramebuffer(e.FRAMEBUFFER,oe.fbo),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,oe.tex,0),oe.broken=e.checkFramebufferStatus(e.FRAMEBUFFER)!==e.FRAMEBUFFER_COMPLETE,e.bindFramebuffer(e.FRAMEBUFFER,null),oe.w=m,oe.h=d,!oe.broken},jt=new Map,At=o=>(jt.has(o)||jt.set(o,e.getUniformLocation(l,o)),jt.get(o)??null),Ye=[],qe=[],It=[],E=(o,r,m,d,i)=>{qe.push(o),It.push(m===void 0?1:d===void 0?2:i===void 0?3:4),Ye.push(r,m??0,d??0,i??0)},dn=new Map,lt=()=>{for(let o=0;o<qe.length;o++){let r=o*4,m=Ye[r],d=Ye[r+1],i=Ye[r+2],f=Ye[r+3],b=dn.get(qe[o]);if(b&&b[0]===m&&b[1]===d&&b[2]===i&&b[3]===f)continue;b?[b[0],b[1],b[2],b[3]]=[m,d,i,f]:dn.set(qe[o],b=[m,d,i,f]);let S=At(qe[o]);It[o]===1?e.uniform1f(S,m):It[o]===2?e.uniform2f(S,m,d):It[o]===3?e.uniform3f(S,m,d,i):e.uniform4f(S,m,d,i,f)}},En=new WeakMap,et=new Set,zt=window.matchMedia("(prefers-reduced-motion: reduce)"),gt=!1,Ut=document.createElement("canvas");Ut.width=Ut.height=1;let k=Ut.getContext("2d",{willReadFrequently:!0}),Kt=/^(?:#[0-9a-f]{3,8}|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)|black|white|transparent)$/i,tt=new Map,kt=o=>{if(!k)return[1,1,1,1];let r=Kt.test(o)&&!/currentcolor/i.test(o),m=r?tt.get(o):void 0;if(m)return[m[0],m[1],m[2],m[3]];let d=document.createElement("span");d.style.color=o,document.body.appendChild(d);let i=getComputedStyle(d).color;d.remove(),k.clearRect(0,0,1,1),k.fillStyle=i,k.fillRect(0,0,1,1);let[f,b,S,w]=k.getImageData(0,0,1,1).data;return r&&(tt.size>400&&tt.clear(),tt.set(o,[f/255,b/255,S/255,w/255])),[f/255,b/255,S/255,w/255]},ge={x:0,y:0,active:!1,moved:!1,mix:0},se={x:0,y:0,over:null,id:-1},ie=new Map,Jt=!1,nt=o=>o.canvas.parentElement,fn=o=>!!o.blob&&Math.abs(se.x-(o.sx-o.bodyX+o.blob.x))<=o.blob.hx&&Math.abs(se.y-(o.sy+o.blob.y))<=o.blob.hy,hn=(o,r)=>{if((Math.abs(se.x-r.sx)>r.hx||Math.abs(se.y-r.sy)>r.hy)&&!fn(r))return!1;if(r.free)return!0;let m=nt(o);return!!m&&se.over instanceof Node&&m.contains(se.over)&&!m.matches(':disabled, [data-disabled], [aria-disabled="true"]')},Qt=o=>{let r=nt(o);for(let[m,d]of ie){let i=nt(m);if(m!==o&&!d.free&&m.visible&&r&&i&&i!==r&&r.contains(i)&&hn(m,d))return!1}return!0},Zt=(o,r,m)=>{let d=ie.get(o);if(!d)return!1;let i=d.press||d.key,f=Ze.on&&i?Ze.press:0;if(m){let b=d.glow.x!==f;return d.glow.x=f,d.glow.v=0,b}return pt(d.glow,f,i?{omega:2*Math.PI/Math.max(Ze.rise,.01),zeta:I(1-Ze.riseBounce,.05,1)}:{omega:2*Math.PI/Math.max(Ze.fade,.01),zeta:1},r)},Wt=":is([role=option],[role=menuitem],[data-glass-item],[data-glass-pick])",ot=new Map,Et=(o,r=!1)=>{if(r)return{...Et(o),...Ba};if(o<=0)return zn;if(o>=1)return Fo;let m={...zn};for(let d of Object.keys(m))m[d]=Ve(zn[d],Fo[d],o);return m},Ht=(o,r,m,d,i,f=!1,b=!1)=>{let S=nt(o);if(!S)return null;let w=ot.get(o);w||ot.set(o,w={glow:{x:0,v:0},spread:{x:0,v:0},x:0,y:0,hold:0,level:0,small:0,height:0,by:-1,key:!1,choice:!1,halo:!1,brief:!1});let L=S.getBoundingClientRect();w.glow.x<.08&&(w.spread.x=w.spread.v=0),w.x=r===void 0?0:I(r-(L.left+L.width/2),-L.width/2,L.width/2),w.y=m===void 0?0:I(m-(L.top+L.height/2),-L.height/2,L.height/2),w.choice=!!d,w.halo=f,w.brief=b,w.height=(d??i??S).offsetHeight,w.small=d?0:1-wt(2,2.4,(i??S).offsetWidth/Math.max(w.height,1));let v=Et(w.small,w.brief);return w.level=Math.min(Math.max(w.glow.x,0)+(d?v.select:1),v.stack),w.hold=v.hold,Q(),w},bt=(o,r,m)=>{let d=ot.get(o);if(!d)return!1;if(m){let L=d.glow.x!==0;return d.glow.x=d.glow.v=d.spread.x=d.spread.v=d.hold=0,L}let i=d.by!==-1||d.key||d.hold>0,f=d.hold>0;d.hold=Math.max(0,d.hold-r);let b=Et(d.small,d.brief),S=pt(d.glow,i?d.level:0,{omega:i?b.riseSpeed:b.fadeSpeed,zeta:1},r),w=pt(d.spread,i||d.glow.x>.004?1:0,{omega:b.spreadSpeed,zeta:1},r);return f||S||w&&d.glow.x>.004},Tt=o=>{let r=ot.get(o);if(!r||r.glow.x<=.004)return;let m=Et(r.small,r.brief),d=Math.max(.5,o.grow??1),i=I(r.spread.x),f=r.choice?m.selectReach+m.selectSpread*i:m.reach+m.spread*i;return{x:r.x/d,y:r.y/d,r:r.height*f,amount:Math.max(0,r.glow.x)*m.amount,blob:1,halo:r.halo?{around:"body",amount:m.halo}:void 0}},ct=new Map,Tn=o=>{let r=ct.get(o);return r||ct.set(o,r={x:{x:0,v:0},y:{x:0,v:0},by:null,driftX:0,driftY:0,own:null,moved:"",scaled:""}),r},Cn=(o,r)=>{let m=o.getBoundingClientRect();return{x:m.left+m.width/2-r.x.x,y:m.top+m.height/2-r.y.x}},Rn=(o,r)=>{r.by=null,o.held=!1},Ln=(o,r,m)=>{let d=ct.get(o);if(!d&&o.grow===void 0)return!1;let i=nt(o);if(!i)return!1;let f=d??Tn(o);f.by&&(o.pull!==!0||!de.on)&&Rn(o,f);let b=1,S=1,w=!1;if(m)f.x.x=f.x.v=f.y.x=f.y.v=f.driftX=f.driftY=0;else if(f.by||f.x.x!==0||f.y.x!==0||f.x.v!==0||f.y.v!==0||f.driftX!==0||f.driftY!==0){let Oe=Math.max(i.offsetWidth,1),Be=Math.max(i.offsetHeight,1),we=Math.max(Oe,Be),Se=we<=de.smallUntil,j=0,Me=0,O=f.by;if(O){let U=Cn(i,f),Ne=Se?O.nowX-O.x-(U.x-O.cx):O.nowX-I(O.nowX,U.x-Oe/2,U.x+Oe/2),Y=Se?O.nowY-O.y-(U.y-O.cy):O.nowY-I(O.nowY,U.y-Be/2,U.y+Be/2),he=Se?de.smallReach+de.smallReachPerPx*we:Math.min(de.reachMax,de.reach+de.reachPerPx*we);j=Or(Ne,he,de.resistance),Me=Or(Y,he,de.resistance),r>0&&(f.driftX+=((U.x-O.lastX)/r-f.driftX)*Math.min(1,r*de.driftIn),f.driftY+=((U.y-O.lastY)/r-f.driftY)*Math.min(1,r*de.driftIn)),O.lastX=U.x,O.lastY=U.y}else f.driftX=Math.abs(f.driftX)<1?0:f.driftX*Math.exp(-r*de.driftOut),f.driftY=Math.abs(f.driftY)<1?0:f.driftY*Math.exp(-r*de.driftOut);let ke=O?{omega:2*Math.PI/(de.follow+de.followPerPx*O.size),zeta:1}:{omega:2*Math.PI/de.release,zeta:1-de.releaseBounce},We=pt(f.x,j,ke,r),Ee=pt(f.y,Me,ke,r),Xe=Se?de.smallStretchMax:de.stretchMax,W=(U,Ne,Y)=>Math.min(Xe,de.stretch*Math.abs(U.x)/Ne+de.stretchPerSpeed*Math.abs(U.v)+de.stretchPerDrift*Math.abs(Y)),st=W(f.x,Oe,f.driftX),Ae=W(f.y,Be,f.driftY);b=(1+st)/Math.sqrt(1+Ae),S=(1+Ae)/Math.sqrt(1+st),w=!!O||We||Ee||f.driftX!==0||f.driftY!==0}let L=Math.abs(f.x.x)>.01||Math.abs(f.y.x)>.01,v=`${f.x.x.toFixed(3)}px`,G=`${f.y.x.toFixed(3)}px`,D=L?f.own?`calc(${f.own[0]} + ${v}) calc(${f.own[1]??"0px"} + ${G})`:`${v} ${G}`:"",B=o.grow??1,Z=Math.abs(b-1)<1e-4&&Math.abs(S-1)<1e-4,ye=Z?B===1?"":B.toFixed(4):`${(B*b).toFixed(5)} ${(B*S).toFixed(5)}`;(D!==f.moved||ye!==f.scaled)&&(w=!0),D!==f.moved&&(i.style.translate=f.moved=D),ye!==f.scaled&&(i.style.scale=f.scaled=ye);let P=o.pulled??(o.pulled={x:0,y:0,sx:1,sy:1});return P.x=L?f.x.x:0,P.y=L?f.y.x:0,P.sx=Z?1:b,P.sy=Z?1:S,w},be=o=>{let r=ge.x-o.screenX,m=ge.y-o.screenY,d=Math.hypot(r,m),i=o.cursorLight?ge.mix:0;return{aim:i>0&&d>.5?Math.round(Math.atan2(m,r)*(360/Math.PI))*Math.PI/360:-Math.PI/2,mix:i}},Bn=(o,r)=>{let m=Ze.on&&r.pointerLight!==!1?I(o.glow.x):0;if(m<=0)return null;let d=.2126*r.surface[0]+.7152*r.surface[1]+.0722*r.surface[2],i=o.onBlob&&o.blob?Math.max(o.blob.hx,o.blob.hy):Math.max(r.hx,r.hy),f=I(Ze.size*2*i,Ze.sizeMin,Math.max(Ze.sizeMin,Ze.sizeMax));return[o.x,o.y,f,m*I(Ve(Ze.strengthDark,Ze.strength,wt(.25,.6,d)))]},He=4,Xn=Array.from({length:He},(o,r)=>["uNear","uNearShape","uNearTint","uNearLine","uNearLook","uNearShade","uNearMirror","uNearGlow","uNearLight"].map(m=>`${m}[${r}]`)),$n=Array.from({length:He},(o,r)=>`uNearPair[${r}]`),_t=Xn[0].length*4+2,mn=o=>o.refraction?o.strength*Math.max(0,o.tune?.mirror??1)*I((1-o.refraction.frost)/.4):0,Vn=o=>{let r=o.reflection?I(o.reflection.height*re.reach,re.reachMin,Math.max(re.reachMin,re.reachMax)):0;return{deep:Math.max(.01,re.depth)*Math.max(1,Math.min(o.hx,o.hy,r||1/0)),reach:mn(o)>0&&o.reflection?r:0,soft:Math.max(0,re.soft)*r}},xe=new Map,pn=new Set,en=!1,Yn=(o,r)=>{let m=nt(o);if(!m||!r||r.width<2||r.height<2)return null;let d=r.scale&&r.scale>0?r.scale:1,i=Math.max(0,Math.min(r.radius,r.hx-.5,r.hy-.5)),f=r.refraction?(r.band??0)*r.unit:0;return{v:o,m:r,host:m,g:d,sx:r.screenX,sy:r.screenY,x:r.screenX+r.bodyX*d,y:r.screenY,hx:Math.max(r.hx,.5*r.unit)*d,hy:Math.max(r.hy,.5*r.unit)*d,r:i*d,fr:Math.min(Math.max(i,f),Math.max(0,Math.min(r.hx,r.hy)-.5))*d,rest:wn*r.unit*d,du:r.unit*d}},qn=(o,r,m,d,i)=>{let f=1/o.du,b=r.m,S=b.refraction,w=b.border?Math.max(0,b.borderWidth??1):0,L=b.border??b.color;i.push((r.x-o.sx)*f,(r.y-o.sy)*f,r.hx*f,r.hy*f),i.push(r.r*f,r.fr*f,Math.max(m*f,.001),Math.max(b.bevel,2)*r.du*f),i.push(b.color[0],b.color[1],b.color[2],S?I(S.frost):0),i.push(L[0],L[1],L[2],w>0?I(b.borderAlpha??1):0),i.push((S?.refract??0)*r.du*f,S?1:0,w*r.g*f,be(b).aim),i.push(b.shadow*b.strength,b.shadowSoftness*r.du*f,b.shadowOffset*r.du*f,r.du*f);let v=Vn(b),G=mn(o.m);i.push(v.deep*r.g*f,v.reach*r.g*f,v.soft*r.g*f,G>0?mn(b)/G:0);let D=b.glow??Tt(r.v);D?i.push((r.sx+D.x*r.g-o.sx)*f,(r.sy+D.y*r.g-o.sy)*f,D.r*r.g*f,Math.max(0,D.amount)):i.push(0,0,1,0);let B=ie.get(r.v),Z=B?Bn(B,b):null;Z?i.push((r.sx+Z[0]*r.g-o.sx)*f,(r.sy+Z[1]*r.g-o.sy)*f,Z[2]*r.g*f,Z[3]):i.push(0,0,1,0),i.push(o.host.compareDocumentPosition(r.host)&Node.DOCUMENT_POSITION_FOLLOWING?1:0,d)},J=o=>{let r=[],m=new Set;for(let b of et){if(b.button!==!0||!b.visible)continue;m.add(b);let S=o.get(b);S===void 0&&o.set(b,S=b.lens(!1));let w=Yn(b,S);w&&r.push(w)}pn=m;let d=new Set,i=new Set,f=new Set;for(let b of r){let S=[];for(let D of r){if(D===b||b.host.contains(D.host)||D.host.contains(b.host))continue;let B=Oo(Math.min(b.rest,D.rest));if(B<=0)continue;let Z=Math.max(Math.abs(D.x-b.x)-b.hx-D.hx,Math.abs(D.y-b.y)-b.hy-D.hy),ye=B*(1-wt(.5,1,Z/B));ye>.05&&S.push({b:D,gap:Z,k:ye,join:(1-wt(B/4,B/2,Z))*I(Bt.light)})}S.sort((D,B)=>D.gap-B.gap);let w=[],L=[];for(let{b:D,k:B,join:Z}of S.slice(0,He))qn(b,D,B,Z,w),L.push(D.host);let v=xe.get(b.v);((v?.length??0)!==w.length||w.some((D,B)=>D!==v[B]))&&d.add(b.v),w.length?(xe.set(b.v,w),f.add(b.v)):xe.delete(b.v);let G=b.v.near??[];(G.length!==L.length||L.some(D=>!G.includes(D)))&&(b.v.near=L.length?L:void 0,i.add(b.v))}for(let b of[...xe.keys()])f.has(b)||(xe.delete(b),d.add(b));return{changed:d,regrouped:i}},je={grain:32,most:.85},Ge=(o,r,m,d,i,f)=>{let b=r.refraction;if(!b?.part||f||(b.blur??0)>0||(b.radial??0)>0||b.bezel&&b.bezel.depth>0||b.magnify<=-1||r.blob||r.droplet&&r.droplet.r>0||r.droplets?.length||o.button===!0&&Bt.on&&xe.get(o)?.length)return null;let S=r.unit,w=b.magnify>=0?1:1/(1+b.magnify),L=Math.max(r.hx,S/2)+2,v=Math.max(r.hy,S/2)+2,G=Math.abs(b.refract)*(1+.35*Math.abs(b.dispersion))*S,D=Math.max(b.blurCenter,b.blurEdge)+Math.log2(Math.max(S*m/2.27,.001)),B=2**(Math.ceil(Math.max(D,0))+2)+4,Z=(we,Se,j)=>{let Me=Math.max(0,Math.floor(I(we*m,0,j)-B)),O=Math.min(j,Math.ceil(I(Se*m,0,j)+B)),ke=Math.min(j,Math.ceil((O-Me)/je.grain)*je.grain);return[Math.max(0,Math.min(Me,j-ke)),ke]},[ye,P]=Z(r.cx+Math.min(0,w*(r.bodyX-L))-G,r.cx+Math.max(0,w*(r.bodyX+L))+G,d),[Oe,Be]=Z(r.cy-w*v-G,r.cy+w*v+G,i);return P*Be<je.most*d*i?{x:ye,y:Oe,w:P,h:Be}:null},Ie=(o,r)=>!o||!!r&&o.x<=r.x&&o.y<=r.y&&o.x+o.w>=r.x+r.w&&o.y+o.h>=r.y+r.h,ze={pad:3,most:.85},rt=(o,r,m,d,i,f)=>{if(i||f||o.blob||o.droplet&&o.droplet.r>0||o.droplets?.length)return null;let b=o.unit,S=Math.max(o.hx/b,.5),w=Math.max(o.hy/b,.5),L=S,v=w,G=w;if(o.shadow*o.strength>0){let we=o.shadowSoftness,Se=o.shadowOffset;if(!(we>0)||!Number.isFinite(Se))return null;L=S+1.5*we,v=w+Math.max(0,we-Se,1.5*we-1.6*Se),G=w+Math.max(0,we+Se,1.5*we+1.6*Se)}let D=b*r,B=(o.cx+o.bodyX)/b,Z=o.cy/b,ye=Math.max(0,Math.floor((B-L)*D)-ze.pad),P=Math.min(m,Math.ceil((B+L)*D)+ze.pad),Oe=Math.max(0,Math.floor((Z-v)*D)-ze.pad),Be=Math.min(d,Math.ceil((Z+G)*D)+ze.pad);return P>ye&&Be>Oe&&(P-ye)*(Be-Oe)<ze.most*m*d?{x:ye,y:Oe,w:P-ye,h:Be-Oe}:null},dt=(o,r,m,d)=>{let i=d!==void 0?d:o.lens(r),f=En.get(o);if(f||En.set(o,f={sent:[],box:""}),!i||i.width<2||i.height<2){o.ctx.clearRect(0,0,o.canvas.width,o.canvas.height),f.sent.length=0;return}let b=`${i.left}|${i.top}|${i.width}|${i.height}`;if(b!==f.box){f.box=b;let R=o.canvas.style;R.left=`${i.left}px`,R.top=`${i.top}px`,R.width=`${i.width}px`,R.height=`${i.height}px`}let S=Math.min(window.devicePixelRatio||1,2),w=Math.max(2,Math.round(i.width*S)),L=Math.max(2,Math.round(i.height*S));(o.canvas.width!==w||o.canvas.height!==L)&&(o.canvas.width=w,o.canvas.height=L,f.sent.length=0);let v=i.unit,G=i.refraction,D=!0,B,Z,ye=!!G&&G.paint.length>1,P=ce(i,S),Oe=G?.part?Ge(o,i,S,w,L,P):null;if(G){B=T.get(o),B||T.set(o,B={back:{tex:null,w:0,h:0},front:{tex:null,w:0,h:0},w:0,h:0,skip:0,at:0,held:null});let R=performance.now(),Le=B.w===w&&B.h===L&&B.skip===P,ve=Ie(B.held,Oe);if(D=!m&&Le&&ve&&R-B.at<ne,!D){let _e=P?Math.max(2,Math.ceil(w/2**P)):w,Dt=P?Math.max(2,Math.ceil(L/2**P)):L,Qe=x(_e,Dt,ye?w:0,ye?L:0);Qe.back.ctx.setTransform(1,0,0,1,0,0),Qe.back.ctx.clearRect(0,0,_e,Dt),P?Qe.back.ctx.setTransform(_e/i.width,0,0,Dt/i.height,0,0):Qe.back.ctx.setTransform(S,0,0,S,0,0),ye&&Qe.front&&(Qe.front.ctx.setTransform(1,0,0,1,0,0),Qe.front.ctx.clearRect(0,0,w,L),Qe.front.ctx.setTransform(S,0,0,S,0,0)),D=G.paint(Qe.back.ctx,(Qe.front??M).ctx)===!1&&Le&&ve,D||(Z=Qe,B.w=w,B.h=L,B.skip=P,B.at=R)}}Ye.length=qe.length=It.length=0;let Be=G?I((1-G.frost)/.4):0,we=i.strength*Math.max(0,i.tune?.mirror??1)*Be,Se=we>.001?i.reflection:void 0;if(r&&i.reflection&&!Se){let R=ee.get(o);R&&(R.due=!0)}let j;if(Se){let R=ee.get(o);R||ee.set(o,R={pic:{tex:null,w:0,h:0},w:0,h:0,at:0,left:0,top:0,reach:0,due:!0,timer:0,busy:!1});let Le=R,ve=I(Se.height*re.reach,re.reachMin,Math.max(re.reachMin,re.reachMax)),_e=Math.max(2,Math.ceil((i.width+2*ve)*ae)),Dt=Math.max(2,Math.ceil((i.height+2*ve)*ae)),Qe=performance.now();if((r||Se.live&&m||R.w!==_e||R.h!==Dt||R.reach!==ve)&&(R.due=!0),R.due&&R.w&&$&&!Se.live&&Qe-R.at<fe)R.busy=!0;else if(R.due&&R.w&&Qe-R.at<pe)R.timer||(R.timer=window.setTimeout(()=>{Le.timer=0,ee.get(o)===Le&&(o.repaint=!0,Q())},pe-(Qe-R.at)));else if(R.due){R.due=!1,(V.canvas.width!==_e||V.canvas.height!==Dt)&&(V.canvas.width=_e,V.canvas.height=Dt);let Jn=V.ctx;Jn.setTransform(1,0,0,1,0,0),Jn.clearRect(0,0,_e,Dt),Jn.setTransform(ae,0,0,ae,ve*ae,ve*ae),Se.paint(Jn,ve),j=R,R.w=_e,R.h=Dt,R.at=Qe,R.left=i.left,R.top=i.top,R.reach=ve,me.push(R),D=!1}E("uAroundBox",(R.left-i.left-R.reach)/v,(R.top-i.top-R.reach)/v,R.w/ae/v,R.h/ae/v),E("uAroundScale",ae*v),E("uReach",ve/v)}else E("uAroundBox",0,0,1,1),E("uAroundScale",1),E("uReach",0);E("uTextured",G?1:0),E("uRefract",G?.refract??0),E("uMag",G?.magnify??0),E("uDisp",G?.dispersion??0),E("uBlurCenter",G?.blurCenter??0),E("uBlurEdge",G?.blurEdge??0),E("uBlurShift",Math.log2(Math.max(v*S/2.27,.001))),E("uFrost",G?.frost??0),E("uBackSkip",P),E("uFrostBlur",Math.max(0,G?.blur??0)/v),E("uFrostMix",I(G?.blurMix??1));let Me=Math.max(0,G?.radial??0);E("uRadial",Me*window.innerWidth/v,Me*window.innerHeight/v);let O=G?.bezel&&G.bezel.depth>0?G.bezel:void 0;E("uBezel",O?O.depth/v:0,O?O.bend/v:0,O?I(O.zoom??1,.25,8):1,O?Math.max(0,O.split??0):0),E("uBezelShine",O?I(O.shine??0):0),E("uCssPx",1/v),E("uSize",w,L),E("uUnit",v*S),E("uDevicePx",1/(v*S)),E("uCenter",i.cx/v,i.cy/v),E("uHalf",Math.max(i.hx/v,.5),Math.max(i.hy/v,.5));let ke=Math.max(0,Math.min(i.radius,i.hx-.5,i.hy-.5)/v);E("uRadius",ke);let We=G?O?O.depth/v:i.band??0:0;E("uBand",We);let Ee=R=>Math.min(Math.max(R,We),Math.max(0,(Math.min(i.hx,i.hy)-.5)/v));E("uFieldRadius",Ee(ke));let[Xe,W,st,Ae]=i.corners?i.corners.map(R=>Math.max(0,Math.min(R,i.hx-.5,i.hy-.5)/v)):[ke,ke,ke,ke];E("uCorners",Xe,W,st,Ae),E("uFieldCorners",Ee(Xe),Ee(W),Ee(st),Ee(Ae)),E("uBodyX",i.bodyX/v),E("uDrop",(i.droplet?.x??0)/v,(i.droplet?.r??0)/v,(i.droplet?.k??0)/v);let U=i.droplets,Ne=U?Math.min(Gr.length,U.length):0;E("uDropCount",Ne);for(let R=0;R<Ne;R++)E(Gr[R],U[R].x/v,U[R].y/v,U[R].r/v,U[R].k/v);let Y=i.blob;E("uBlob",(Y?.x??0)/v,(Y?.y??0)/v,(Y?.hx??0)/v,(Y?.hy??0)/v),E("uBlobShape",(Y?.r??0)/v,(Y?.k??0)/v),E("uBlobNeck",(Y?.neck?.x??0)/v,(Y?.neck?.w??0)/v),E("uBlobFade",Y?.fade?.amount??0,Y?.fade?.reach??.5);let he=Y?.material;E("uBlobMat",I(he?.frost??0),Math.max(0,he?.blur??0)/v,Math.max(.05,he?.bendCurve??1.6),.35*Math.max(.05,he?.bendDepth??1)),E("uBlobLine",Math.max(0,he?.borderWidth??0)/v,I(he?.borderAlpha??0),he?1:0,I(he?.borderShade??1));let Te=he?.color??i.color;E("uBlobLook",Te[0],Te[1],Te[2],Math.max(0,he?.saturation??i.tune?.saturation??1)),E("uBevel",Math.max(i.bevel,2));let ue=i.tune??{};E("uRim",.55*i.strength*(ue.rim??1)),E("uCaustic",.08*i.strength*(ue.caustic??1)),E("uInner",.1*i.strength*(ue.inner??1)),E("uTopRefl",.3*i.strength*(ue.reflection??1)),E("uTopBase",.02*i.strength*(ue.reflection??1)),E("uRimWidth",Math.max(.05,ue.rimWidth??1)),E("uFresnel",.02*(ue.fresnel??1));let Ce=i.reflection?I(i.reflection.height*re.reach,re.reachMin,Math.max(re.reachMin,re.reachMax)):0,Nn=Math.max(.01,re.depth)*Math.max(1,Math.min(i.hx,i.hy,Ce||1/0))/v;E("uMirror",I(re.line)*we,re.band*we,Nn,I(re.dim)),E("uSoft",Math.max(0,re.soft)*Ce/v);let Pt=Math.max(re.near+re.mid+re.far,.001);E("uSeen",re.near/Pt,re.mid/Pt,re.far/Pt,Math.max(0,re.gain)),E("uBounce",Math.max(0,re.bounce),I(re.tint)*Be),E("uFall",Math.max(.05,re.fall)),E("uUnder",Math.max(0,re.under),Math.max(re.under+.001,re.underFull)),E("uBendCurve",Math.max(.05,ue.bendCurve??1.6)),E("uEdgeBand",.35*Math.max(.05,ue.bendDepth??1)),E("uSaturation",Math.max(0,ue.saturation??1)),E("uFrostEdge",Math.max(.05,ue.frostEdge??1)),E("uShadow",i.shadow*i.strength),E("uShadowSoft",i.shadowSoftness),E("uShadowOffset",i.shadowOffset),E("uShadowFlush",i.shadowFlush?1:0),E("uSurface",...i.surface),E("uColor",...i.color),E("uEdgeClear",i.edgeClear),E("uBorder",...i.border??i.color);let Xt=i.outline&&i.outline.alpha>0?Math.max(0,i.outline.width):0;E("uBorderWidth",i.border?(Math.max(0,i.borderWidth??1)+Xt)/v:0),E("uOutline",...i.outline?.color??i.color,Xt?I(i.outline.alpha):0),E("uOutlineWidth",Xt/v),E("uBorderAlpha",I(i.borderAlpha??1));let{aim:rn,mix:Kn}=be(i);E("uLightDir",Math.cos(rn),Math.sin(rn)),E("uLightMix",Kn);let ut=i.glow??Tt(o);E("uGlow",(ut?.x??0)/v,(ut?.y??0)/v,(ut?.r??0)/v,Math.max(0,ut?.amount??0)),E("uGlowHalo",ut?.halo?ut.halo.around==="blob"&&Y?2:1:0,I(ut?.halo?.amount??0)),E("uGlowBlob",I(ut?.blob??1));let le=ie.get(o),Rt=i.lightOf&&i.lightOf!==o?ie.get(i.lightOf):void 0;if(Rt)le={...Rt,x:Rt.x+Rt.sx-Rt.bodyX-i.screenX,y:Rt.y+Rt.sy-i.screenY};else if(Ze.on&&i.pointerLight!==!1){if(!le){let Le=nt(o);le={glow:{x:0,v:0},x:0,y:0,press:!1,key:!1,free:!!Le&&getComputedStyle(Le).pointerEvents==="none",sx:0,sy:0,hx:0,hy:0,bodyX:0,blob:null,onBlob:!1},ie.set(o,le)}le.sx=i.screenX+i.bodyX,le.sy=i.screenY,le.hx=i.hx,le.hy=i.hy,le.bodyX=i.bodyX,le.blob=Y?{x:Y.x,y:Y.y,hx:Y.hx,hy:Y.hy}:null;let R=le.press||se.id!==-1&&hn(o,le)&&Qt(o);R!==le.press&&(Jt=!0,R&&(le.x=se.x-i.screenX,le.y=se.y-i.screenY,le.onBlob=fn(le)&&(Math.abs(se.x-le.sx)>le.hx||Math.abs(se.y-le.sy)>le.hy))),le.press=R}let $t=le?Bn(le,i):null;$t?E("uLight",$t[0]/v,$t[1]/v,$t[2]/v,$t[3]):E("uLight",0,0,1,0);let vt=o.button===!0&&Bt.on?xe.get(o):void 0,an=vt?Math.min(He,vt.length/_t):0;E("uNearCount",an),an&&E("uNearFade",Math.max(.01,Bt.lightFade));for(let R=0;R<an;R++){let Le=Xn[R];for(let ve=0;ve<Le.length;ve++){let _e=R*_t+ve*4;E(Le[ve],vt[_e],vt[_e+1],vt[_e+2],vt[_e+3])}E($n[R],vt[R*_t+_t-2],vt[R*_t+_t-1])}if(D&&f.sent.length===Ye.length&&Ye.every((R,Le)=>R===f.sent[Le]))return;f.sent=Ye.slice(),(t.width<w||t.height<L)&&(t.width=Math.max(t.width,w),t.height=Math.max(t.height,L)),e.viewport(0,0,w,L),e.activeTexture(e.TEXTURE0),B&&Z?B.held=y(B.back,Z.back.canvas,!0,Oe):e.bindTexture(e.TEXTURE_2D,B?.back.tex??te.back),e.activeTexture(e.TEXTURE1),B&&Z?.front&&ye?y(B.front,Z.front.canvas,!1):e.bindTexture(e.TEXTURE_2D,ye&&B?.front.tex||te.front),e.activeTexture(e.TEXTURE2),j?y(j.pic,V.canvas,!0):e.bindTexture(e.TEXTURE_2D,Se&&ee.get(o)?.pic.tex||te.back),lt();let Ue=G&&!Y?.material?Math.max(0,G.blur??0)*Math.min(1,Math.max(.05,ue.frostEdge??1))*S:0,Re=Ue>=De.sigma&&4*i.hx*i.hy*S*S>=De.area?Math.min(De.most,Math.floor(Ue/De.texel)):0,sn=Re>=2?Math.ceil(w/Re)+1:0,ln=Re>=2?Math.ceil(L/Re)+1:0;if(Re>=2&&Gt(sn,ln)){let R=1/(Re*oe.w),Le=1/(Re*oe.h);e.activeTexture(e.TEXTURE3),e.bindTexture(e.TEXTURE_2D,te.front),e.bindFramebuffer(e.FRAMEBUFFER,oe.fbo),e.invalidateFramebuffer(e.FRAMEBUFFER,[e.COLOR_ATTACHMENT0]),e.viewport(0,0,sn,ln),e.uniform4f(K,1,Re,R,Le),e.drawArrays(e.TRIANGLES,0,3),e.bindFramebuffer(e.FRAMEBUFFER,null),e.viewport(0,0,w,L),e.bindTexture(e.TEXTURE_2D,oe.tex),e.uniform4f(K,2,Re,R,Le),q=2}else q&&(e.uniform4f(K,0,1,0,0),q=0);let $e=rt(i,S,w,L,an,!!ut?.halo);$e&&(e.enable(e.SCISSOR_TEST),e.scissor($e.x,L-$e.y-$e.h,$e.w,$e.h)),e.drawArrays(e.TRIANGLES,0,3),o.ctx.clearRect(0,0,w,L),$e?(e.disable(e.SCISSOR_TEST),o.ctx.drawImage(t,$e.x,t.height-L+$e.y,$e.w,$e.h,$e.x,$e.y,$e.w,$e.h)):o.ctx.drawImage(t,0,t.height-L,w,L,0,0,w,L),o.drawn?.()},xt=new Set,Ct=o=>{let r=!1;for(let m of[...xt])m(o)?r=!0:xt.delete(m);return r},at=!1,Nt=0,ft=o=>{let r=Nt?Math.min((o-Nt)/1e3,.03333333333333333):.016666666666666666;Nt=o,at=Ct(r),at?requestAnimationFrame(ft):Nt=0},tn=()=>{at||!xt.size||(at=!0,requestAnimationFrame(ft))},Ke=0,Je=0,nn=o=>{if(Ke=0,gt)return;let r=Je?Math.min((o-Je)/1e3,1/30):1/60;Je=o;let m=zt.matches,d=ge.active&&!m?1:0,i=ge.mix;ge.mix+=(d-ge.mix)*Math.min(1,r*6),Math.abs(ge.mix-d)<.002&&(ge.mix=d);let f=ge.moved||ge.mix!==i;ge.moved=!1;let b=ge.mix!==d;$=C||b,Ct(r)&&(b=$=!0);let S=Bt.on;if(!S&&xe.size){for(let v of xe.keys())v.near=void 0,v.dirty=!0;xe.clear()}let w=[],L=en;en=!1;for(let v of et){let G=v.step(r,m),D=Ln(v,r,m),B=G||D,Z=Zt(v,r,m),ye=bt(v,r,m),P=Z||ye;(B||P)&&(b=$=!0);let Oe=S&&v.button===!0;if(Oe&&v.visible!==pn.has(v)&&(L=!0),!v.visible)continue;let Be=v.repaint===!0;if(B||P||v.dirty||Be||f){let we=v.dirty;v.dirty=!1,v.repaint=!1,Oe?w.push({v,refresh:we,repaint:B||we||Be}):dt(v,we,B||we||Be)}}if(S&&(w.length||L)){let v=new Map;for(let B of w)v.set(B.v,B.v.lens(B.refresh));let{changed:G,regrouped:D}=J(v);for(let B of w)dt(B.v,B.refresh,B.repaint||D.has(B.v),v.get(B.v));for(let B of G)B.visible&&!w.some(Z=>Z.v===B)&&dt(B,!1,D.has(B),v.get(B))}if(Jt&&(b=!0),Jt=!1,b)for(let v of me)v.busy=!0;if(me.length=0,C=b,b)Q();else{Ke||(Je=0);let v=!1;for(let[G,D]of ee)D.busy&&(D.busy=!1,D.due=!0,D.at=0,G.repaint=!0,v=!0);v&&Q()}},Q=()=>{!Ke&&!gt&&(Ke=requestAnimationFrame(nn))},Fe=()=>{for(let o of et)o.dirty=!0;Q()};window.addEventListener("pointermove",o=>{o.pointerType==="mouse"&&(ge.x=o.clientX,ge.y=o.clientY,ge.active=!0,ge.moved=!0,Q())},{passive:!0}),document.documentElement.addEventListener("pointerleave",()=>{ge.active=!1,ge.moved=!0,Q()}),window.addEventListener("pointerdown",o=>{if(!de.on||o.button!==0||zt.matches||!(o.target instanceof Node)||Do.has(o))return;let r=null,m=null;for(let f of et){let b=nt(f);if(!(f.pull!==!0||!b||!b.contains(o.target)||b.matches(':disabled, [data-disabled], [aria-disabled="true"]'))){if(ct.get(f)?.by)return;(!m||m.contains(b))&&(r=f,m=b)}}if(!r||!m)return;let d=Tn(r);if(!d.moved){let f=getComputedStyle(m).translate;d.own=!f||f==="none"?null:f.split(" ")}let i=Cn(m,d);d.by={id:o.pointerId,x:o.clientX,y:o.clientY,nowX:o.clientX,nowY:o.clientY,cx:i.x,cy:i.y,lastX:i.x,lastY:i.y,size:Math.max(m.offsetWidth,m.offsetHeight)},d.driftX=d.driftY=0,r.held=!0,Q()},{passive:!0,capture:!0}),window.addEventListener("pointermove",o=>{for(let r of ct.values())r.by?.id===o.pointerId&&(r.by.nowX=o.clientX,r.by.nowY=o.clientY,Q())},{passive:!0,capture:!0});let An=o=>{for(let[r,m]of ct)m.by?.id===o.pointerId&&(Rn(r,m),Q())};window.addEventListener("pointerup",An,{passive:!0,capture:!0}),window.addEventListener("pointercancel",An,{passive:!0,capture:!0});let gn=()=>{ge.moved=!0,Q()};window.addEventListener("pointermove",o=>{!Ze.on||o.pointerId!==se.id||(se.x=o.clientX,se.y=o.clientY,se.over=o.target,gn())},{passive:!0,capture:!0}),window.addEventListener("pointerdown",o=>{!Ze.on||o.button!==0||Do.has(o)||(se.x=o.clientX,se.y=o.clientY,se.over=o.target,se.id=o.pointerId,gn())},{passive:!0,capture:!0});let jn=o=>{if(o.pointerId===se.id){se.id=-1;for(let r of ie.values())r.press=!1;gn()}};window.addEventListener("pointerup",jn,{passive:!0,capture:!0}),window.addEventListener("pointercancel",jn,{passive:!0,capture:!0}),window.addEventListener("pointerdown",o=>{if(o.button!==0||Do.has(o)||!(o.target instanceof Node))return;let r=o.target instanceof Element?o.target.closest(Wt):null,m=r&&!r.matches('[data-disabled], [aria-disabled="true"]')?r:null,d=null,i=null;for(let b of et){let S=nt(b);!S||S.matches(':disabled, [data-disabled], [aria-disabled="true"]')||(b.button===!0?!(b.pressArea??S).contains(o.target):!m||b.choices===!1||!b.visible||!S.contains(m))||(!i||i.contains(S))&&(d=b,i=S)}let f=d&&Ht(d,o.clientX,o.clientY,d.button===!0?void 0:m??void 0);f&&(f.by=o.pointerId)},{passive:!0,capture:!0});let bn=o=>{for(let r of ot.values())r.by===o.pointerId&&(r.by=-1,Q())};window.addEventListener("pointerup",bn,{passive:!0,capture:!0}),window.addEventListener("pointercancel",bn,{passive:!0,capture:!0});let _n=o=>{if(o.key!==" "&&o.key!=="Enter")return;let r=o.type==="keydown";if(r&&o.repeat)return;if(!r){for(let S of ot.values())S.key=!1;return Q()}let m=document.activeElement;if(!m)return;let d=m.closest(Wt),i=d&&!d.matches('[data-disabled], [aria-disabled="true"]')?d:null,f=null,b=null;for(let S of et){let w=nt(S);if(!(!w||w.matches(':disabled, [data-disabled], [aria-disabled="true"]')))if(S.button===!0){if(!m.contains(S.canvas))continue;let L=Ht(S);L&&(L.key=!0)}else i&&S.choices!==!1&&S.visible&&w.contains(i)&&(!b||b.contains(w))&&(f=S,b=w)}if(f&&i){let S=i.getBoundingClientRect(),w=Ht(f,S.left+S.width/2,S.top+S.height/2,i);w&&(w.key=!0)}Q()};window.addEventListener("keydown",_n,!0),window.addEventListener("keyup",_n,!0),window.addEventListener("focusout",()=>{for(let o of ot.values())o.key=!1;Q()},!0);let on=o=>{if(o.key!==" "&&o.key!=="Enter")return;let r=o.type==="keydown";if(r&&(!Ze.on||o.repeat))return;let m=document.activeElement;for(let[d,i]of ie){let f=r&&!i.free&&!!m&&m.contains(d.canvas);f&&!i.key&&!i.press&&(i.x=i.bodyX,i.y=0),i.key=f}Q()};return window.addEventListener("keydown",on,!0),window.addEventListener("keyup",on,!0),window.addEventListener("focusout",()=>{for(let o of ie.values())o.key=!1;Q()},!0),new MutationObserver(Fe).observe(document.documentElement,{attributes:!0,attributeFilter:["class","data-theme","style"]}),new MutationObserver(Fe).observe(document.body,{attributes:!0,attributeFilter:["data-theme"],subtree:!0}),window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change",Fe),window.addEventListener("resize",Fe,{passive:!0}),t.addEventListener("webglcontextlost",()=>{gt=!0;for(let o of et)o.lost(),o.ctx.clearRect(0,0,o.canvas.width,o.canvas.height);for(let[o,r]of ct){let m=nt(o);o.held=!1,m&&r.moved&&(m.style.translate=""),m&&r.scaled&&(m.style.scale="")}ct.clear(),tn(),fo=void 0}),{add:o=>{et.add(o),en=!0,Q()},remove:o=>{et.delete(o),ie.delete(o),ot.delete(o),o.button===!0&&(en=!0,Q()),xe.delete(o),pn.delete(o),o.near=void 0;let r=ct.get(o);if(r){ct.delete(o),o.held=!1;let i=nt(o);i&&r.moved&&(i.style.translate=""),i&&r.scaled&&(i.style.scale="")}let m=ee.get(o);m&&(ee.delete(o),clearTimeout(m.timer),e.deleteTexture(m.pic.tex));let d=T.get(o);d&&(T.delete(o),e.deleteTexture(d.back.tex),e.deleteTexture(d.front.tex))},wake:Q,light:(o,r)=>{o.button===!0||r?.press?Ht(o,void 0,void 0,void 0,r?.on,r?.press===!0&&o.button!==!0,r?.brief):Ht(o,void 0,void 0,r?.on??nt(o)??void 0,void 0,!1,r?.brief)},lit:o=>(ot.get(o)?.glow.x??0)>.004||(ie.get(o)?.glow.x??0)>.004,drive:o=>(xt.add(o),gt?tn():Q(),()=>{xt.delete(o)}),resolveColor:kt}}var fo;function ho(){return typeof window>"u"?null:(fo===void 0&&(fo=Da()),fo)}var Fa=0;function Mn(t,e,n,a,s,l){e||(e={});var c,p,_=e;if("ref"in _)for(p in _={},e)p=="ref"?c=e[p]:_[p]=e[p];var h={type:t,props:_,key:n,ref:c,__k:null,__:null,__b:0,__e:null,__c:null,constructor:void 0,__v:--Fa,__i:-1,__u:0,__source:s,__self:l};if(typeof t=="function"&&(c=t.defaultProps))for(p in c)_[p]===void 0&&(_[p]=c[p]);return H.vnode&&H.vnode(h),h}var Wr=1.08,Oa=1.04,Hr=.08,Ga=6,Ia=.25,Xr=new WeakMap;var $r=.16,Vr=.15,mo={x:24,y:20},Un={amount:.5,in:30,out:5,even:4,back:12},po={after:120,apart:50},Yr=0,qr=0;function za(t,e){let n=()=>{let a=Math.max(Yr,qr+po.after)-performance.now();if(a>0)return t(window.setTimeout(n,a));Yr=performance.now()+po.apart,t(0),e()};t(window.setTimeout(n,po.after))}var Go=24,Io=128,zo=`
${Ir}
/* Layered, so a utility class on the host (absolute, fixed) still wins over relative. */
@layer components{:where([data-glass-host]){position:relative;isolation:isolate}}
/* Unlayered on purpose: once the glass draws, it must beat the host's own fill utilities. */
/* No grey flash on a tap: the glass answers the press itself. */
[data-glass-host],[data-glass-anchor]{-webkit-tap-highlight-color:transparent}
[data-glass-host][data-glass-ready]{background:transparent!important;border-color:transparent!important;box-shadow:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}
@keyframes glass-marquee{to{transform:translateX(-50%)}}
[data-glass-marquee]{animation:glass-marquee var(--glass-marquee-duration,5s) linear infinite}
/* Swapped labels and icons rise from a soft blur; a check draws itself in. */
@keyframes glass-in{from{opacity:0;filter:blur(3px);transform:translateY(4px)}}
[data-glass-in]{animation:glass-in var(--glass-swap-time,.38s) var(--glass-swap-ease,cubic-bezier(.2,.8,.2,1)) both}
/* What a button says changes letter by letter, each letter out of a blur and the dark (GlassSwap). */
@keyframes glass-letter{from{opacity:0;filter:blur(10px) brightness(0)}}
[data-glass-letter]{animation:glass-letter var(--glass-letter-time,.4s) var(--glass-letter-ease,ease-out) both;animation-delay:calc(var(--glass-c,0) * .01s)}
@keyframes glass-draw{from{stroke-dashoffset:25}}
[data-glass-draw]{stroke-dasharray:25;animation:glass-draw .42s cubic-bezier(.65,0,.35,1) .12s both}
@keyframes glass-spin{to{transform:rotate(1turn)}}
[data-glass-spin]{animation:glass-spin .8s linear infinite}
[data-glass-ready] [data-glass-fallback]{visibility:hidden}
/* A hidden fallback stops moving too. Its marquee ran on unseen, on the main thread, and made the browser work out the page's layers again on every frame of anything else on the page. */
[data-glass-ready] [data-glass-fallback] [data-glass-marquee]{animation:none}
/* Reduced motion keeps what is not movement: a swap fades, a spinner breathes instead of turning. */
@keyframes glass-fade{from{opacity:0}}
@keyframes glass-breathe{50%{opacity:.35}}
@media (prefers-reduced-motion:reduce){[data-glass-marquee],[data-glass-draw]{animation:none}[data-glass-in],[data-glass-letter]{animation:glass-fade .15s ease-out both}[data-glass-spin]{animation:glass-breathe 1.6s ease-in-out infinite}}
`;function Ua(){return Mn("style",{href:"liquid-glass",precedence:"default",children:zo})}function jr({material:t="clear",droplet:e="none",tint:n=.6,blur:a=0,backdrop:s,live:l=!1,slack:c=0,except:p,trigger:_,disabled:h=!1,swell:g=!0,pulse:y,pulseHold:u,pull:M=!0,restHeight:A,optics:F}){let X=mt(null),z=mt(e);z.current=e;let x=Math.max(0,typeof c=="number"?c:c.x??0),N=Math.max(0,typeof c=="number"?c:c.y??0),ce=typeof c=="object"&&!!c.fixedWidth,T=mt({tint:n,blur:a,optics:F,restHeight:A});T.current={tint:n,blur:a,optics:F,restHeight:A};let V=mt(null);xn(()=>V.current?.(),[e,n,a,F,A]);let me=mt(null),ee=mt(u);ee.current=u;let ae=mt(null),pe=mt(e);xn(()=>{let $=pe.current;pe.current=e,$!==e&&$!=="none"&&e!=="none"&&ae.current?.()},[e]);let fe=mt(y);return xn(()=>{Object.is(fe.current,y)||(fe.current=y,me.current?.())},[y]),xn(()=>{let $=X.current,C=$?.parentElement,te=$?.getContext("2d"),ne=h?null:ho();if(!$||!C||!te||!ne)return;let De=t==="clear",K=0,q=0,oe=!1,Gt=null,jt=null,At=[1,1,1],Ye=[[1,1,1],[1,1,1]],qe=null,It=1,E=null,dn=!1,lt=1,En=!1,et=!1,zt=!1,gt=!1,Ut=!1,k={canvas:document.createElement("canvas"),ctx:null,key:"",at:0,stale:!0,fill:"",size:"",lx:0,ly:0,sx:0,sy:0,pinned:[],painted:[],pins:[],rigid:!1,ex:0,ey:0,a:1,d:1,e:0,f:0,box:{left:0,top:0,right:0,bottom:0},read:"",scrolled:!1,timer:0,near:void 0},Kt={x:0,v:0},tt={x:0,v:0},kt={x:0,v:0},ge={x:1,v:0},se={x:0,v:0},ie=[],Jt=[],nt=(J,je,Ge,Ie)=>{let ze=`${je.toFixed(1)}|${Ge.toFixed(3)}|${Ie.toFixed(3)}`;if(Jt[J]===ze)return;Jt[J]=ze;let rt=ie[J].el.style;rt.setProperty("--glass-drop-x",`${je.toFixed(1)}px`),rt.setProperty("--glass-drop-size",Ge.toFixed(3)),rt.setProperty("--glass-drop-out",Ie.toFixed(3))},fn=0,hn=0,Qt=[],Zt=0,Wt=0,ot=0,Et=!1,Ht=()=>{Et=!1,gt?(tt.v+=mo.x,kt.v+=mo.y):ot=$r},bt=0,Tt=0,ct="",Tn="",Cn="",Rn=J=>{ct!==J&&(ct=J,J?C.style.setProperty("--glass-bend",J):C.style.removeProperty("--glass-bend"))},Ln=()=>1+2*Ga/Math.max(K,1),be={canvas:$,ctx:te,dirty:!0,visible:!1,button:g,pull:M&&g,grow:1,step:(J,je)=>{if(je){Kt.x=tt.x=kt.x=Kt.v=tt.v=kt.v=0,se.x=oe&&z.current==="apart"?1:0,se.v=0;for(let Q of Qt)Q.x=se.x,Q.v=0;return Zt=se.x?0:1,Tt=gt?1:0,Wt=ot=bt=0,Et=!1,Rn(""),ge.x=1,be.grow=1,lt!==1&&(be.dirty=!0),lt=1,!1}let Ge=Wt>0;Wt=Math.max(0,Wt-J);let Ie=ot>0;ot=Math.max(0,ot-J);let ze=gt||Ge||Ie?1:0,rt=zt||g&&be.held===!0||Ge,dt=rt?Math.min(Wr,Ln()):ze?Math.min(Oa,Ln()):1,xt=pt(Kt,rt?1:0,Mt.press,J),Ct=pt(tt,ze,Mt.hoverX,J),at=pt(kt,ze,Mt.hoverY,J),Nt=pt(ge,dt,Mt.press,J),ft=z.current==="apart"&&be.visible&&!zt,tn=ie.length>0,Ke=oe?pt(se,ft?1:0,tn?ft?Mt.budBody:Mt.budIn:ft?Mt.dropletOut:Mt.dropletIn,J):!1;hn=tn&&ft?hn+J:0;for(let Q=0;Q<ie.length;Q++){let Fe=ft&&hn>=St.wait+(Q?St.lead+(Q-1)*St.stagger:0);(pt(Qt[Q]??(Qt[Q]={x:0,v:0}),Fe?1:0,Fe?Mt.budOut:Mt.budIn,J)||ft&&!Fe)&&(Ke=!0)}Zt=I(Zt+(ft?-1:1)*J*12),Et&&(ft||se.x<Vr)&&Ht(),bt=I(bt+((Ge?1:0)-bt)*Math.min(1,J*(Ge?Un.in:Un.out))),!Ge&&bt<.004&&(bt=0),Tt=I(Tt+(ze-Tt)*Math.min(1,J*(ze>Tt?Un.even:Un.back)));let Je=bt*Un.amount*2*Hr;Rn(bt?`${(1+Je*(tt.x-Tt)*q/Math.max(K,1)).toFixed(4)} ${(1+Je*(kt.x-Tt)).toFixed(4)}`:""),be.grow=ge.x;let nn=1-lt>.004;return lt=nn?lt+(1-lt)*Math.min(1,J*14):1,xt||Ct||at||Nt||Ke||Ge||Ie||Et||bt>0||nn||De&&l&&be.visible},lens:J=>{if(J){K=C.offsetWidth,q=C.offsetHeight;let j=getComputedStyle(C),Me=W=>W.endsWith("%")?Math.min(K,q)*parseFloat(W)/100:parseFloat(W)||0,O=Me(j.borderTopLeftRadius);Gt=O>=Math.min(K,q)/2-.5?null:O;let ke=[O,Me(j.borderTopRightRadius),Me(j.borderBottomRightRadius),Me(j.borderBottomLeftRadius)];jt=Gt!==null&&ke.some(W=>Math.abs(W-O)>.01)?ke:null;let We=oe,Ee=z.current==="none"?[]:[...C.children].filter(W=>W.hasAttribute("data-glass-drop"));oe=Ee.length>0,ie=Ee.length>1?Ee.map(W=>({x:W.offsetLeft+C.clientLeft+W.offsetWidth/2-K/2,y:W.offsetTop+C.clientTop+W.offsetHeight/2-q/2,r:W.offsetWidth/2,el:W})).sort((W,st)=>W.x-st.x).slice(0,4):[],Jt.length=0,fn=ie.length?Math.max(0,K/2-(ie[0].x-ie[0].r-Math.max(0,ie[1].x-ie[1].r-ie[0].x-ie[0].r))):0,oe!==We&&ne.wake();let Xe=ne.resolveColor(Ur(C.parentElement));if(At=[Xe[0],Xe[1],Xe[2]],De){let W=T.current.optics,st=.2126*At[0]+.7152*At[1]+.0722*At[2],Ae=W?.tintColor||getComputedStyle(C).getPropertyValue("--glass-tint").trim()||(st>.5?"":W?.dark?.tintColor??""),U=Ae?ne.resolveColor(Ae):null,Ne=U?[U[0],U[1],U[2]]:st>.5?[1,1,1]:[0,0,0],Y=.2126*Ne[0]+.7152*Ne[1]+.0722*Ne[2]>.5?"light":"dark";C.dataset.glassTone!==Y&&(C.dataset.glassTone=Y),dn=Y==="dark",Ye=[Ne,Ne];let he=dn?{...W,...W?.dark}:W,Te=he?.borderColor&&(he.borderAlpha??0)>0?ne.resolveColor(he.borderColor):null;qe=Te?[[Te[0],Te[1],Te[2]],[Te[0],Te[1],Te[2]]]:null,It=Te?I((he?.borderAlpha??0)*Te[3]):1;let ue=(he?.outlineAlpha??0)>0?ne.resolveColor(he?.outlineColor||"#000000"):null;E=ue?{color:[ue[0],ue[1],ue[2]],alpha:I((he?.outlineAlpha??0)*ue[3])}:null,lt=1,et=!0}else{let W="glassReady"in C.dataset,st=C.style.transition;C.style.transition="none",W&&delete C.dataset.glassReady;let Ae=getComputedStyle(C),U=ne.resolveColor(Ae.backgroundColor),Ne=Ae.borderTopStyle==="solid"&&parseFloat(Ae.borderTopWidth)||0,Y=ne.resolveColor(Ae.borderTopColor),he=Ae.backgroundImage!=="none"||Ae.borderTopStyle!=="solid"&&Ae.borderTopStyle!=="none";W&&(C.dataset.glassReady="",getComputedStyle(C).backgroundColor),C.style.transition=st;let Te=cn(At,[U[0],U[1],U[2]],U[3]),ue=Ne>0&&Y[3]>.02?cn(Te,[Y[0],Y[1],Y[2]],Y[3]):null;En=he||U[3]<.02&&!ue;let Ce=et?cn(Ye[0],Ye[1],lt):Te,Nn=et&&qe?cn(qe[0],qe[1],lt):ue??Te,Pt=et&&(Ce.some((Xt,rn)=>Math.abs(Xt-Te[rn])>.004)||!!qe!=!!ue);Ye=[Ce,Te],qe=ue?[Nn,ue]:null,lt=Pt?0:1,et=!0,Pt&&ne.wake()}}if(K<2||q<2)return null;if(En)return Ut&&(Ut=!1,delete C.dataset.glassReady),null;let je=I(Kt.x,-.12,1.15),Ge=Math.max(.5,ge.x),Ie=Ve(1,Math.min(Wr,Ln()),je)/Ge,ze=q*Hr/Ge,rt=ie.length>0,dt=oe?I(se.x,0,rt?1.2:1.06):0,xt=rt?fn*dt:q*(1+Ia)*dt,Ct=Math.max(1,T.current.restHeight??q),at=q/2*Ie+ze*kt.x,Nt=(K/2-q/2)*Ie+ze*Ve(tt.x-kt.x,tt.x*.5,wt(0,.15,dt)),ft=rt?Math.ceil((ie[ie.length-1].x-(K/2-fn))*St.overshoot)+2:0,tn=Math.max(K/2*Ie+ze*tt.x,!rt&&dt>.001?Nt+at:0),Ke=be.pulled?.sx??1,Je=be.pulled?.sy??1,nn=Ke===1&&Je===1?0:Math.max(K,q)<=de.smallUntil?de.smallStretchMax:de.stretchMax,Q=g?Math.ceil(Oo(q)/4)+3:0,Fe=T.current.optics,An=(Fe?.shadow??1)>0,gn=(g?34:34*.6)*Math.max(.05,Fe?.shadowSoftness??1)*1.5,jn=((g?22:22*.5)*Math.max(0,Fe?.shadowOffset??1)*1.6+gn)/wn,bn=An&&(Fe?.shadowSoftness??1)>1?Math.ceil(Ct*gn/wn)+8:0,_n=Fe?.bendMode!=="bezel"?0:Fe.bendDepth===void 0?Math.min(.3*Math.min(K,q),36):I(Fe.bendDepth)*Math.min(K,q)/2,on=_n>0?{depth:_n,bend:(Fe?.refraction??2)*.5*_n,zoom:Fe?.zoom,split:.2*Math.max(0,Fe?.dispersion??.6),shine:Fe?.rimShine}:void 0,o=on&&on.bend<0?Math.ceil(-on.bend)+2:0,r=Math.max(8,Math.ceil(tn*(1+nn)-K/2+2),Q,ft,bn,o),m=Math.max(10,Math.ceil(at*(1+nn)-q/2+2),Q,Math.ceil(bn/3),o),d=Math.max(An?Math.round(Ct*Math.max(.8,jn+.08)+4)+(bn?8:0):m,o),i=m+(x>0||N>0?(Go-(Math.ceil(q)+m+d)%Go)%Go:0),f=x>0&&!ce?(Io-(Math.ceil(K)+2*r)%Io)%Io:0,b=`${r+K/2}px ${i+q/2}px`,S=Ke===1&&Je===1?"":`${(1/Ke).toFixed(6)} ${(1/Je).toFixed(6)}`;(S!==Tn||S&&b!==Cn)&&($.style.transformOrigin=Cn=b,$.style.scale=Tn=S);let w=C.getBoundingClientRect(),L=I(Kt.x),v=Ct/wn,G=Ve(wn*.42,62,L),D=Gt===null?999:Gt*(at/(q/2)),B=jt?jt.map(j=>j*(at/(q/2))):void 0,{tint:Z,blur:ye,optics:P}=T.current,Oe=Math.max(I(P?.light??1,0,3),1e-4),Be=q*.34*Je*wt(0,.15,dt)*(1-wt(.8,1,dt)),we=Math.hypot(at*Je,xt*Ie*Ke/2)-at*Je,Se=rt?ie.flatMap((j,Me)=>{let O=Math.min(Qt[Me]?.x??0,1+St.overshoot),ke=Ve(St.seed,1,wt(0,Math.min(1,St.grown+Me*St.grownStep),O)),We=Ve(Ve(ie[0].x,j.x,I(St.from)),j.x,O);if(nt(Me,We-j.x,ke,I(O)),O<=.001)return[];let Ee=Ct*St.softness*wt(0,.15,O)*(1-wt(.8,1,O));return[{x:We,y:j.y,r:j.r*ke,k:Ee*(1-.6*Zt)}]}):void 0;return{left:-r-C.clientLeft,top:-i-C.clientTop,width:K+2*r+f,height:q+i+d,unit:v,cx:r+K/2,cy:i+q/2,hx:((K/2-xt/2)*Ie+ze*tt.x)*Ke,hy:at*Je,radius:D,corners:B,bodyX:-xt/2*Ie*Ke,droplets:Se,droplet:!rt&&dt>.001?{x:Nt*Ke,r:at*Je,k:Ve(Be,Math.min(Be,4*we),Zt)}:void 0,bevel:(Gt===null?G:Math.min(G,D/v*1.2))*Math.max(.05,P?.bevel??1),band:Gt===null||oe?void 0:G*.35*Math.max(.05,P?.bendDepth??1),shadow:.12*Ve(.55,1,L)*Math.max(0,P?.shadow??1)/Oe,shadowSoftness:34*Ve(.6,1,L)*Math.max(.05,P?.shadowSoftness??1),shadowOffset:22*Ve(.5,1,L)*Math.max(0,P?.shadowOffset??1),shadowFlush:P?.shadowFlush,strength:Oe,tune:P&&{rim:P.rim,rimWidth:P.rimWidth,fresnel:P.fresnel,inner:P.inner,reflection:P.reflection,caustic:P.caustic,mirror:P.mirror,bendCurve:P.bendCurve,bendDepth:P.bendDepth,saturation:P.saturation,frostEdge:P.frostEdge},color:cn(Ye[0],Ye[1],lt),border:qe?cn(qe[0],qe[1],lt):void 0,borderAlpha:De?It:void 0,borderWidth:De?P?.borderWidth:void 0,outline:De&&E?{...E,width:Math.max(0,P?.outlineWidth??1)}:void 0,surface:At,edgeClear:.2,cursorLight:P?.cursorLight??!0,pointerLight:!0,reflection:De?{height:Ct,live:l,paint:(j,Me)=>{let O=C.getBoundingClientRect(),ke={left:O.left+(O.width-K)/2-r,top:O.top+(O.height-q)/2-i,width:K+2*r+f,height:q+i+d};Dr(j,(s?C.closest(s):null)??document.body,ke,Me,{skip:We=>We===C||We.hasAttribute("data-glass-skip")||!!p&&We.matches(p),onStale:He})}}:void 0,refraction:De?{paint:j=>{j.translate(r,i);let Me=zr(At),O=Me!==k.fill;k.fill=Me,j.fillStyle=Me,j.fillRect(-r,-i,K+2*r+f,q+i+d);let ke=(s?C.closest(s):null)??document.body,We=C.getBoundingClientRect(),Ee=We.left+(We.width-K)/2,Xe=We.top+(We.height-q)/2,W=j.canvas,st=`${W.width}:${W.height}:${Math.round(Ee*2)}:${Math.round(Xe*2)}:${Math.round(scrollX)}:${Math.round(scrollY)}`,Ae=performance.now();k.ctx||(k.ctx=k.canvas.getContext("2d"));let U={left:Ee-r,top:Xe-i,right:Ee+K+r,bottom:Xe+q+d},Ne=Ee-k.lx+scrollX-k.sx,Y=Xe-k.ly+scrollY-k.sy,he=k.pinned.filter(Ue=>{let Re=Ue.getBoundingClientRect();return Re.width>0&&Re.height>0&&Re.right>U.left&&Re.left<U.right&&Re.bottom>U.top&&Re.top<U.bottom}),Te=scrollX===k.sx&&scrollY===k.sy?he.every(Ue=>k.painted.includes(Ue)):k.rigid&&!he.length&&!k.pins.some(Ue=>Ue.right>Ne-r&&Ue.left<Ne+K+r&&Ue.bottom>Y-i&&Ue.top<Y+q+d),ue=!l&&Te&&k.size===`${W.width}:${W.height}`&&Math.abs(Ne)<.05&&Math.abs(Y)<.05,Ce=j.getTransform(),Nn=st!==k.key,Pt=!l&&k.ex+k.ey>0&&Te&&Ce.a===k.a&&Ce.d===k.d&&Ne-r>k.box.left-.05&&Y-i>k.box.top-.05&&Ne+K+r<k.box.right+.05&&Y+q+d<k.box.bottom+.05,Xt=k.scrolled;k.scrolled=!1,k.near!==be.near&&(k.near=be.near,k.stale=!0);let rn=Ae-k.at>(l?12:120),Kn=ue&&Xt,ut=!!k.ctx&&(k.stale||(Pt?O:Nn&&!ue||rn&&!Kn));if(clearTimeout(k.timer),k.timer=0,k.ctx&&ut){k.stale=!1,k.key=st,k.at=Ae,k.size=`${W.width}:${W.height}`,k.lx=Ee,k.ly=Xe,k.sx=scrollX,k.sy=scrollY;let Ue=l?0:x,Re=l?0:N,sn=Math.round(Ue*Ce.a),ln=Math.round(Re*Ce.d);k.ex=sn,k.ey=ln,k.a=Ce.a,k.d=Ce.d,k.e=Ce.e,k.f=Ce.f,k.box={left:-r-Ue,top:-i-Re,right:K+r+Ue,bottom:q+d+Re};let $e={left:U.left-Ue,top:U.top-Re,right:U.right+Ue,bottom:U.bottom+Re};(k.canvas.width!==W.width+2*sn||k.canvas.height!==W.height+2*ln)&&(k.canvas.width=W.width+2*sn,k.canvas.height=W.height+2*ln);let R=k.ctx;R.setTransform(1,0,0,1,0,0),R.clearRect(0,0,k.canvas.width,k.canvas.height),R.setTransform(Ce.a,Ce.b,Ce.c,Ce.d,Ce.e+sn,Ce.f+ln);let Le={pinned:[],touched:!1,loose:!1};Po(R,ke,{origin:{left:Ee,top:Xe},region:$e,pinnedIn:U,skip:ve=>ve===C||ve.hasAttribute("data-glass-skip")||!!be.near?.includes(ve)||!!p&&ve.matches(p),onStale:()=>{k.stale=!0,be.dirty=!0,ne.wake()},found:Le}),k.pinned=Le.pinned,k.rigid=!Le.loose,k.painted=[],k.pins=[];for(let ve of Le.touched?Le.pinned:[]){let _e=ve.getBoundingClientRect();_e.width>0&&_e.height>0&&_e.right>U.left&&_e.left<U.right&&_e.bottom>U.top&&_e.top<U.bottom&&(k.painted.push(ve),k.pins.push({left:_e.left-Ee,top:_e.top-Xe,right:_e.right-Ee,bottom:_e.bottom-Xe}))}}j.save(),j.setTransform(1,0,0,1,0,0);let le=Pt&&!ut,Rt=le?-Math.round(k.ex+k.a*Ne+k.e-Ce.e):-k.ex,$t=le?-Math.round(k.ey+k.d*Y+k.f-Ce.f):-k.ey;j.drawImage(k.canvas,Rt,$t),j.restore(),(le?!ue||!Xt&&Ae-k.at>po.after:Kn&&rn&&!ut)&&za(Ue=>k.timer=Ue,()=>{k.stale=!0,be.repaint=!0,ne.wake()});let vt=`${W.width}:${W.height}:${Rt}:${$t}`,an=vt!==k.read;return k.read=vt,le&&an&&(qr=Ae),ut||O||an},refract:Ve(44,37,L)*Math.max(0,P?.refraction??1),magnify:Math.max(0,P?.magnify??0),dispersion:Math.max(0,P?.dispersion??.12),blurCenter:Math.max(0,P?.clearBlur??.35),blurEdge:Math.max(0,P?.clearBlurEdge??2.2),frost:I(dn?P?.dark?.tint??Z:Z),blur:ye,blurMix:P?.frostMix,radial:P?.bendMode==="radial"?.065*Math.max(0,P?.refraction??1):void 0,bezel:on}:void 0,screenX:w.left+w.width/2,screenY:w.top+w.height/2,scale:w.width/Math.max(K*Ke,.001)}},drawn:()=>{Ut||(Ut=!0,C.dataset.glassReady="")},lost:()=>{delete C.dataset.glassReady,be.grow=1}},Bn=()=>C.matches(":disabled, [aria-disabled='true']"),He=()=>{be.dirty=!0,ne.wake()};V.current=He,ae.current=()=>{!g||C.matches(":disabled")||(oe&&z.current==="merged"&&se.x>=Vr?Et=!0:Ht(),He())},me.current=()=>{!g||C.matches(":disabled")||(gt&&(tt.v+=mo.x,kt.v+=mo.y),Wt=Math.max(0,ee.current??$r),ne.light(be),He())},Xr.set(C,()=>{ne.light(be),He()});let Xn=()=>Xr.delete(C),$n=()=>{!g||Bn()||(zt=!0,ne.wake())},_t=()=>{zt=!1,ne.wake()},mn=J=>{!g||J.pointerType!=="mouse"||Bn()||(gt=!0,He())},Vn=()=>{zt=!1,gt=!1,He()},xe=(_?C.closest(_):null)??C;xe!==C&&(be.pressArea=xe),xe.addEventListener("pointerdown",$n),xe.addEventListener("pointerup",_t),xe.addEventListener("pointercancel",_t),xe.addEventListener("pointerenter",mn),xe.addEventListener("pointerleave",Vn);let pn=new IntersectionObserver(([J])=>{be.visible=J.isIntersecting,He()});pn.observe(C);let en=new ResizeObserver(He);en.observe(C),C.addEventListener("glass-measure",He);let Yn=new MutationObserver(He);Yn.observe(C,{childList:!0,attributes:!0,attributeFilter:["class","disabled","aria-pressed","aria-checked","aria-selected","aria-expanded","data-state"]});let qn=J=>{let je=J.target instanceof Element?J.target:null;if(!je)k.scrolled=!0;else if(je.contains(C))k.stale=!0;else{let Ge=je.getBoundingClientRect(),Ie=$.getBoundingClientRect();if(!(Ge.right>Ie.left&&Ge.left<Ie.right&&Ge.bottom>Ie.top&&Ge.top<Ie.bottom))return}be.repaint=!0,ne.wake()};return De&&addEventListener("scroll",qn,{passive:!0,capture:!0}),ne.add(be),()=>{ne.remove(be),clearTimeout(k.timer),te.clearRect(0,0,$.width,$.height),pn.disconnect(),en.disconnect(),C.removeEventListener("glass-measure",He),Yn.disconnect(),removeEventListener("scroll",qn,{capture:!0}),xe.removeEventListener("pointerdown",$n),xe.removeEventListener("pointerup",_t),xe.removeEventListener("pointercancel",_t),xe.removeEventListener("pointerenter",mn),xe.removeEventListener("pointerleave",Vn),delete C.dataset.glassReady,delete C.dataset.glassTone,C.style.removeProperty("--glass-bend");for(let J of ie)for(let je of["--glass-drop-x","--glass-drop-size","--glass-drop-out"])J.el.style.removeProperty(je);$.style.scale="",V.current=null,me.current=null,ae.current=null,Xn()}},[t,s,l,x,N,ce,p,_,h,g,M]),Mn(ht,{children:[Mn(Ua,{}),Mn("canvas",{ref:X,"aria-hidden":!0,style:{position:"absolute",zIndex:-1,maxWidth:"none",pointerEvents:"none",width:0,height:0}})]})}var Wa=["button.btn","a.btn",".btn-filled",".btn2",".header-icon-btn",".home-ai-btn",".efab-btn",".sugg",".send-btn",".upload-btn",".tool-dl",".memory-btn",".oe-dialog-btn",".oe-dropdown-btn",".pv-btn",".save-btn","button.pill","button.chip",".new-chat",".pill-btn",".chip-btn"].join(","),Ha=[".chat-inputbar",".composer",".efab-card",".modal-box",".pv-box",".tool-card",".interactive-card",".project-card",".status-card","[data-liquid-panel]"].join(","),Xa=28,$a={bendMode:"radial",borderColor:"#000000",borderAlpha:0,borderWidth:.95,outlineColor:"#000000",outlineAlpha:0,outlineWidth:.1,frostMix:1,frostEdge:1,saturation:1.5,refraction:1,bendDepth:.7,bendCurve:12,dispersion:0,magnify:0,light:0,cursorLight:!1,shadow:0,dark:{tintColor:"#282828",tint:.62,borderColor:"#ffffff",borderAlpha:.45,outlineColor:"#000000",outlineAlpha:.17}};function Va({host:t,kind:e,material:n}){let a=mt(null);return io(()=>{let l=a.current?.querySelector("canvas");l&&(t.prepend(l),qt.get(t).canvas=l)},[]),Ot("div",{ref:a},Ot(jr,e==="panel"?{material:"clear",tint:.7,blur:3,swell:!1,optics:$a}:{material:n,pull:!0}))}var qt=new Map,Sn=new Map,kn=null,go=null,Wn=null,Hn=0;function Ya(t){let e=getComputedStyle(t);if(e.backgroundImage!=="none"&&!e.backgroundImage.startsWith("linear-gradient(160deg"))return null;let n=l=>{let c=l.match(/^rgba?\(([^)]+)\)$/);if(!c)return l==="transparent"?0:1;let p=c[1].split(/[,\s/]+/).filter(Boolean);return p.length>3?parseFloat(p[3]):1},a=n(e.backgroundColor),s=parseFloat(e.borderTopWidth)>0&&e.borderTopStyle!=="none"&&n(e.borderTopColor)>.02;return a<.02&&!s?null:a>.85?"tinted":"clear"}function Kr(t,e){if(qt.has(t)||qt.size>=Xa||!t.offsetWidth)return;let n=getComputedStyle(t);if(e==="panel"&&/(auto|scroll)/.test(n.overflowY+n.overflowX))return;let a=e==="panel"?"clear":Ya(t);if(!a)return;let s=document.createElement("div");qt.set(t,{box:s}),t.setAttribute("data-glass-host",""),ao(Ot(Va,{host:t,kind:e,material:a}),s)}function Uo(t){let e=qt.get(t);e&&(qt.delete(t),ao(null,e.box),e.canvas?.remove(),t.removeAttribute("data-glass-host"),t.removeAttribute("data-glass-ready"))}function Jr(){if(Hn=0,!!kn){for(let[t,e]of qt)(!t.isConnected||e.canvas&&e.canvas.parentElement!==t)&&Uo(t);for(let t of Sn.keys())t.isConnected||(kn.unobserve(t),Sn.delete(t));for(let[t,e]of[[Wa,"button"],[Ha,"panel"]])for(let n of document.querySelectorAll(t)){let a=Sn.get(n);a?a.near&&Kr(n,a.kind):(Sn.set(n,{kind:e,near:!1}),kn.observe(n))}}}var qa=()=>{Hn||(Hn=window.setTimeout(Jr,150))};function As(){if(ja(),matchMedia("(prefers-reduced-transparency: reduce)").matches||!ho())return!1;Wn=document.createElement("style");let t=document.documentElement.style.colorScheme==="dark";return Wn.textContent=zo+(t?":where([data-glass-host]){--glass-tint:#3c3c3c}":""),document.head.appendChild(Wn),kn=new IntersectionObserver(e=>{for(let n of e){let a=n.target,s=Sn.get(a);s&&(s.near=n.isIntersecting,n.isIntersecting?Kr(a,s.kind):Uo(a))}},{rootMargin:"120px"}),go=new MutationObserver(e=>{e.some(n=>[...n.addedNodes,...n.removedNodes].some(a=>a.nodeName!=="CANVAS"))&&qa()}),go.observe(document.body,{childList:!0,subtree:!0}),Jr(),!0}function ja(){clearTimeout(Hn),Hn=0,kn?.disconnect(),go?.disconnect(),kn=go=null;for(let t of[...qt.keys()])Uo(t);Sn.clear(),Wn?.remove(),Wn=null}export{As as start,ja as stop};
