export const css=`
:root{--ink:#203e30;--pine:#254f3b;--moss:#526756;--line:#c7caba;--page:#f6f3e7;--paper:#fffdf4;--rust:#904422;--sans:ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;--serif:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
*{box-sizing:border-box}
html,body{background:var(--page);color:var(--ink);height:auto;min-height:100%;overflow:visible;touch-action:auto}
body{margin:0;font:17px/1.42 var(--serif);user-select:text;-webkit-user-select:text}
body:before{content:'';display:block;height:5px;background:var(--pine)}
button,a,input,summary{font:inherit;color:inherit;cursor:pointer;touch-action:manipulation}
button{padding:0;background:none;border:0;text-align:left}
button:disabled{opacity:.5;cursor:default}
:focus-visible{outline:3px solid #bc7c38;outline-offset:3px}
header,main,footer{width:min(100% - 42px,960px);margin:auto}
header,footer,.between,.tabs,.line{display:flex;align-items:center;justify-content:space-between;gap:12px}
header{padding:calc(14px + env(safe-area-inset-top)) 0 14px;border-bottom:1px solid var(--line)}
.brand{font-size:26px;letter-spacing:-1.2px}
.brand i{font-size:16px;color:var(--moss);margin-left:10px;letter-spacing:0}
.tools{display:flex;gap:18px}
.tools button,footer,.small,summary,.tabs button,.tag,.note,.hint,select{font:500 13px/1.4 var(--sans)}
.tools button,footer button,.link{min-height:40px;text-decoration:underline;text-underline-offset:4px;text-decoration-color:#8a9d89}
main{padding:28px 0 38px}
.label{font:700 11px/1.4 var(--sans);text-transform:uppercase;letter-spacing:1.5px;color:var(--moss)}
.top{margin-bottom:25px}
.tabs{border:1px solid #a3ad99;padding:3px;border-radius:6px;gap:0}
.tabs button{padding:9px 14px;border-radius:3px;color:var(--moss)}
.tabs .on{background:var(--pine);color:var(--paper)}
.clock{margin-top:6px;display:flex;gap:4px}
.clock span{height:4px;width:18px;background:#d6d5c7}
.clock .light{background:#648369}
.clock .now{background:#b25b30}
h1,h2,p{margin:0}h1{font-weight:400;line-height:1.06;letter-spacing:-.04em;font-size:clamp(38px,5vw,55px);margin:8px 0 14px}
h2{font-weight:400;font-size:25px;letter-spacing:-.5px;line-height:1.2;margin:8px 0 14px}
p+p{margin-top:10px}
.story{font-size:20px;line-height:1.44;max-width:35em}
.quote{font-style:italic;color:#744123;margin-top:12px}
.grid{display:grid;grid-template-columns:minmax(0,1.48fr) minmax(0,1fr);gap:clamp(22px,5vw,62px)}
aside{border-left:1px solid var(--line);padding-left:clamp(20px,3vw,40px)}
.small,.note,.hint,footer{color:var(--moss)}.note{margin-top:9px}
small{display:block;font:400 13px/1.4 var(--sans);color:var(--moss);margin-top:3px}
.list{margin:14px 0 20px;display:grid;gap:9px}
.option{position:relative;display:block;width:100%;border:1px solid var(--line);border-radius:6px;background:var(--paper);padding:13px 36px 13px 16px;font-size:19px;line-height:1.22}
.option:after{position:absolute;right:14px;top:50%;transform:translateY(-50%);content:'›';color:#708774;font:23px var(--serif)}
.option.picked{border-color:var(--pine);background:#e2eadb;box-shadow:inset 3px 0 var(--pine)}
.option.picked:after{content:'✓';font-size:16px;color:var(--pine)}
@media(hover:hover){.option:hover{border-color:var(--pine);background:#edf0e3}.primary:hover{background:#193629}}
.action{margin-top:24px}
.primary{display:block;padding:14px 17px;background:var(--pine);width:100%;border-radius:5px;color:#fffdf2;text-align:center;font:600 15px/1.3 var(--sans)}
.deal{display:flex;align-items:start;gap:10px;margin:14px 0;cursor:pointer;font-size:16px}
.deal input{accent-color:var(--pine);width:19px;height:19px;flex:none;margin:2px 0 0}
.refusal,.alert{padding:13px 15px;border-left:3px solid var(--rust);background:#f1e6d5;color:#7a3d23;margin-bottom:14px}
.tag{display:inline-block;background:#e7ebdb;padding:5px 9px;border-radius:4px}
.sep{margin-top:22px;border-top:1px solid var(--line);padding-top:17px}
.row{padding:10px 0;border-bottom:1px solid #d5d7c8}
.row:last-child{border:0}
.row b,.line b{font-weight:600}.log{padding:9px 0;font-size:16px}
.log+.log{border-top:1px solid #dbdbce}
.log span{margin-right:8px;font:12px var(--sans);color:var(--rust);font-variant-numeric:tabular-nums}
.hint{margin:10px 0 0;line-height:1.5}
table{width:100%;border-collapse:collapse;font:14px/1.35 var(--sans)}
th,td{text-align:left;padding:9px 6px;border-bottom:1px solid var(--line)}
th{font-size:12px;color:var(--moss)}td:first-child{font:17px var(--serif)}
tr.here{background:#e2e8d7}
.nowtext{color:var(--rust)}
details{margin:14px 0}summary{padding:9px 0;color:var(--moss)}
.details{border-top:1px solid var(--line)}
footer{border-top:1px solid var(--line);padding:10px 0 calc(20px + env(safe-area-inset-bottom))}
footer>a{text-decoration:underline;text-underline-offset:3px}
.sheet{max-width:610px;margin:auto}
.sheet p{margin:14px 0}
@media(max-width:720px){
 header,main,footer{width:calc(100% - 34px)}
 .brand i{display:none}
 .grid{display:block}
 aside{border-left:none;padding:22px 0 0;border-top:1px solid var(--line);margin-top:25px}
 main{padding:16px 0 26px}
 header{padding:calc(6px + env(safe-area-inset-top)) 0 6px}
 .top{margin-bottom:18px}.tabs button{padding:9px 10px}.tabs{flex:none}
 .clock span{width:12px}.clock{gap:3px}.label{font-size:10px;letter-spacing:1px}
 .story{font-size:18px}.option{font-size:18px;padding:11px 32px 11px 13px}
 .action{margin-top:18px}.list{margin:10px 0 14px;gap:7px}
 .tools{gap:13px}h1{margin:6px 0 10px}
 .dayline{letter-spacing:.5px}
}
@media(max-width:365px){.tabs button{font-size:12px;padding:8px 6px}.tools{gap:9px}.tools button{font-size:12px}.brand{font-size:23px}.dayline{font-size:9px}}
`;
