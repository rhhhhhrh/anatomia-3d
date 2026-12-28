// Build named, independently inspectable structures from the original part_of
// table. Specific regions claim their own triangles before their parent organ.
const ord="first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth".split(" ");
const sides=[["left","左","l"],["right","右","r"]];
const bone="#eedec5",cartilage="#a5c7ce",soft="#cc6958";
export function humanPlan(){
  const list=[];
  function add(system,id,name,en,color,tags="",keys=[en]){
    list.push({system,id,name,en,color,tags:tags.split(" ").filter(Boolean),keys});
  }
  function pair(system,base,zh,en,color,tag="",suffix=""){
    for(const [side,label,s] of sides) add(system,base+"-"+s,label+zh,side+" "+en,color,tag+" "+side+" "+suffix);
  }
  const b=(...args)=>add("bone",...args);
  b("jaw","下颌骨","mandible",bone,"head");
  b("hyoid","舌骨","hyoid bone",bone,"head");
  b("frontal-bone","额骨","frontal bone",bone,"head skull");
  b("occipital-bone","枕骨","occipital bone",bone,"head skull");
  for(const [key,zh,en] of [["maxilla","上颌骨","maxilla"],["parietal-bone","顶骨","parietal bone"],["temporal-bone","颞骨","temporal bone"],["zygomatic","颧骨","zygomatic bone"],["nasal","鼻骨","nasal bone"]])pair("bone",key,zh,en,bone,"head skull");
  b("skull","颅底及面颅小骨","skull",bone,"head skull");
  b("sternum","胸骨","sternum",bone,"chest");
  for(const [id,name,en,tag] of [
    ["clavicle","锁骨","clavicle","chest shoulder"],["scapula","肩胛骨","scapula","chest shoulder"],
    ["humerus","肱骨","humerus","arm shoulder"],["radius","桡骨","radius","arm forearm"],
    ["ulna","尺骨","ulna","arm forearm"],["hip","髋骨","hip bone","pelvis"],
    ["femur","股骨","femur","leg knee"],["patella","髌骨","patella","leg knee"],
    ["tibia","胫骨","tibia","leg knee"],["fibula","腓骨","fibula","leg knee"],
  ])pair("bone",id,name,en,bone,tag);
  for(const [side,label,s] of sides){
    for(let i=0;i<12;i++)b("rib-"+s+(i+1),label+"第"+(i+1)+"肋骨",side+" "+ord[i]+" rib",bone,"chest rib "+side);
    for(let i=0;i<7;i++)b("costal-"+s+(i+1),label+"第"+(i+1)+"肋软骨",side+" "+ord[i]+" costal cartilage",cartilage,"chest cartilage "+side);
    for(const [en,zh] of [["scaphoid","手舟骨"],["lunate","月骨"],["triquetral","三角骨"],["pisiform","豌豆骨"],["trapezium","大多角骨"],["trapezoid","小多角骨"],["capitate","头状骨"],["hamate","钩骨"]]){
      b(en+"-"+s,label+zh,side+" "+en,"#efcba3","hand carpal "+side);
    }
    const fingers=["thumb","index finger","middle finger","ring finger","little finger"], fingerZh=["拇指","示指","中指","环指","小指"];
    const toes=["big toe","second toe","third toe","fourth toe","little toe"],toeZh=["拇趾","第2趾","第3趾","第4趾","第5趾"];
    for(let i=0;i<5;i++){
      b("metacarpal-"+s+(i+1),label+"第"+(i+1)+"掌骨",side+" "+ord[i]+" metacarpal bone","#ebd8b4","hand palm finger"+i+" "+side);
      b("metatarsal-"+s+(i+1),label+"第"+(i+1)+"跖骨",side+" "+ord[i]+" metatarsal bone",bone,"foot "+side);
      for(const [en,zh] of [["proximal","近节"],["middle","中节"],["distal","远节"]]){
        if(!i&&en==="middle")continue;
        b("finger-"+s+(i+1)+"-"+en,label+fingerZh[i]+zh+"指骨",en+" phalanx of "+side+" "+fingers[i],bone,"hand phalanx finger"+i+" "+side);
        b("toe-"+s+(i+1)+"-"+en,label+toeZh[i]+zh+"趾骨",en+" phalanx of "+side+" "+toes[i],bone,"foot toe "+side);
      }
    }
    for(const [key,en,zh] of [["talus","talus","距骨"],["calcaneus","calcaneus","跟骨"],["medial","medial cuneiform bone","内侧楔骨"],["intermediate","intermediate cuneiform bone","中间楔骨"],["lateral","lateral cuneiform bone","外侧楔骨"],["cuboid","cuboid bone","骰骨"]])b(key+"-"+s,label+zh,side+" "+en,bone,"foot tarsal "+side);
    b("navicular-"+s,label+"足舟骨","navicular bone of "+side+" foot",bone,"foot tarsal "+side);
  }
  b("c1","寰椎","atlas",bone,"spine neck");
  b("c2","枢椎","axis",bone,"spine neck");
  b("sacrum","骶骨","sacrum",bone,"spine pelvis");
  for(const [prefix,zh,en,start,end,tag] of [["c","颈","cervical",3,7,"neck"],["t","胸","thoracic",1,12,"chest"],["l","腰","lumbar",1,5,"waist"]]){
    for(let i=start;i<=end;i++)b(prefix+i,"第"+i+zh+"椎",ord[i-1]+" "+en+" vertebra",bone,"spine "+tag);
  }
  b("discs","椎间盘","intervertebral disk",cartilage,"spine");
  for (const [id,zh,en] of [["tongue","舌","tongue"],["lower-gum","下牙龈","gingiva of lower jaw"],["upper-gum","上牙龈","gingiva of upper jaw"]])add("digest",id,zh,en,"#d77b76","head mouth");
  pair("digest","salivary","下颌下腺","submandibular gland","#d68478","head mouth");
  pair("muscle","transverse","胸横肌","transversus thoracis",soft,"deep chest");
  for(const [side,label,s] of sides)add("muscle","retinaculum-"+s,label+"腕屈肌支持带","flexor retinaculum of "+side+" wrist","#d4c5a6","forearm "+side);
  for(const [key,zh,en,col] of [
    ["aortic-valve","主动脉瓣","aortic valve","#ffe1bc"],["pulmonary-valve","肺动脉瓣","pulmonary valve","#a9d7d6"],
    ["mitral","二尖瓣","mitral valve","#ffcfab"],["tricuspid","三尖瓣","tricuspid valve","#f2d3af"],
    ["atrium-r","右心房","right atrium","#b5575a"],["atrium-l","左心房","left atrium","#d86152"],
    ["ventricle-r","右心室","right ventricle","#c04c4d"],["ventricle-l","左心室","left ventricle","#d94f44"],
    ["coronary-l","左冠状动脉","left coronary artery","#ff8770"],["coronary-r","右冠状动脉","right coronary artery","#fd8068"],
    ["coronary-sinus","冠状静脉窦","coronary sinus tree","#577ea9"],
    ["pulmonary-trunk","肺动脉干","pulmonary trunk","#528dba"],
    ["ascending-aorta","升主动脉","ascending aorta","#eb6452"],["aortic-arch","主动脉弓","arch of aorta","#ed6a53"],
  ])add("heart",key,zh,en,col,"chest cardiac "+(key.includes("valve")||["mitral","tricuspid"].includes(key)?"valve":""));
  pair("heart","pa","肺动脉","pulmonary artery","#5c95bd","pulmonary chest");
  pair("heart","pv-upper","上肺静脉","superior pulmonary vein","#ec7464","pulmonary chest");
  pair("heart","pv-lower","下肺静脉","inferior pulmonary vein","#e96a5b","pulmonary chest");
  add("heart","marginal-vein","右缘静脉","right marginal vein","#638bad","chest cardiac");
  add("lung","trachea","气管","trachea","#bedad2","chest airway");
  pair("lung","bronchus","主支气管","main bronchus","#bbd8d0","chest airway");
  pair("lung","bronchi","支气管树","bronchial tree","#b5d8cd","chest airway");
  add("lung","diaphragm","膈肌","diaphragm","#aa5147","chest floor");
  // The top level "left lung" set also contains airways. Assign the
  // missing segment explicitly and keep the lingular arteries independent.
  list.find(p=>p.id==="bronchi-l").keys.push("left apical segmental bronchial tree");
  add("heart","lung-branches-l","左肺舌段动脉","lingular arteries","#6493bc","pulmonary chest left",["superior lingular artery","inferior lingular artery"]);
  add("digest","ileocecal","回盲交界","ileocecal junction","#cc786b","abdomen");
  for (const [id,zh,en,col] of [
    ["esophagus","食管","esophagus","#d98372"],["gallbladder","胆囊","gallbladder","#86a664"],
    ["bile-duct","肝总管","common hepatic duct","#acc875"],["pancreas","胰腺","pancreas","#e8b173"],
    ["stomach","胃","stomach","#de887a"],["duodenum","十二指肠","duodenum","#d49475"],
    ["jejunum","空肠","jejunum","#e3a181"],["ileum","回肠","ileum","#dd8a75"],
    ["appendix","阑尾","appendix","#cb7665"],["ascending-colon","升结肠","ascending colon","#ce7368"],
    ["transverse-colon","横结肠","transverse colon","#d68274"],["descending-colon","降结肠","descending colon","#c76a65"],
    ["rectum","直肠","rectum","#bf7262"],["colon","大肠","large intestine","#d28370"],
    ["liver","肝脏","liver","#974a43"]
  ])add("digest",id,zh,en,col,"abdomen");
  pair("urinary","kidney","肾","kidney","#b15443","abdomen");
  pair("urinary","ureter","输尿管","ureter","#ebbb84","abdomen");
  add("urinary","bladder","膀胱","urinary bladder","#de987b","pelvis");
  pair("endocrine","adrenal","肾上腺","adrenal gland","#eeb762","abdomen");
  add("endocrine","pituitary","垂体","pituitary gland","#ffc97d","head");
  add("immune","thymus","胸腺","thymus","#d8a1a9","chest");
  for(const [id,zh,en,col] of [
    ["cerebellum","小脑","cerebellum","#cd9280"],["pons","脑桥","pons","#ddb699"],
    ["medulla","延髓","medulla oblongata","#e4b492"],["midbrain","中脑","midbrain","#e2aa83"],
    ["diencephalon","间脑","diencephalon","#d59475"],["cord","脊髓中央管","central canal of spinal cord","#f1d39c"],
  ])add("neural",id,zh,en,col,id==="cord"?"spine":"head brain");
  pair("neural","cingulate","扣带回","cingulate gyrus","#ecac83","head brain");
  pair("neural","lateral-ventricle","侧脑室","lateral ventricle","#a9cfdd","head brain");
  pair("neural","internal-capsule","内囊","internal capsule","#eed9b4","head brain");
  for(const [id,zh,en,col] of [
    ["hippocampus","海马","hippocampus","#d17965"],["frontal","额叶","frontal lobe","#e8b89b"],
    ["temporal","颞叶","temporal lobe","#d89b89"],["parietal","顶叶","parietal lobe","#e0af88"],
    ["occipital","枕叶","occipital lobe","#c7897b"],["insula","岛叶","insula","#d18c7a"],
    ["hemisphere","大脑半球","cerebral hemisphere","#e6b69a"],
  ])pair("neural",id,zh,en,col,"head brain");
  add("neural","brain","第四脑室","fourth ventricle","#a9cfdd","head brain");
  for(const [side,label,s] of sides)add("eye","anterior-chamber-"+s,label+"眼前房","anterior chamber of "+side+" eyeball","#b3d6df","head "+side);
  for(const [id,zh,en,col] of [
    ["iris","虹膜","iris","#437774"],["lens","晶状体","lens","#c6e6e9"],["sclera","巩膜","sclera","#e9e4dd"],
    ["choroid","脉络膜","choroid","#9d4941"],["vitreous","玻璃体","vitreous body","#a5d0db"],
    ["cornea","角膜","cornea","#bfebf4"],["eyeball","眼球","eyeball","#eaded1"],
    ["lacrimal","泪腺","lacrimal gland","#e49c88"],["eye","眼及附属结构","eye","#b36259"],
  ])pair("eye",id,zh,en,col,"head");
  for(const [id,zh,en,area] of [
    ["pectoral","胸大肌","pectoralis major","chest"],["minor","胸小肌","pectoralis minor","chest deep"],
    ["serratus","前锯肌","serratus anterior","chest"],["oblique","腹外斜肌","external oblique","waist"],
    ["rhomboid","大菱形肌","rhomboid major","chest deep"],["rhomboid-small","小菱形肌","rhomboid minor","chest deep"],
    ["subclavius","锁骨下肌","subclavius","shoulder deep"],["levator","肩胛提肌","levator scapulae","shoulder deep"],
    ["psoas","腰大肌","psoas major","waist deep"],["piriformis","梨状肌","piriformis","pelvis deep"],
    ["obturator","闭孔内肌","obturator internus","pelvis deep"],["brachialis","肱肌","brachialis","arm deep"],
    ["coracobrachialis","喙肱肌","coracobrachialis","arm"],["anconeus","肘肌","anconeus","arm"],
    ["iliotibial","髂胫束","iliotibial tract","leg"],
  ])pair("muscle",id,zh,en,id==="iliotibial"?"#ead4b2":area.includes("deep")?"#af4840":soft,area);
  const artery="#ed574c",vein="#538dc9";
  // A cerebral branch can be indexed under both parent arteries. Give the
  // shared branches their own IDs before assigning the paired neck vessels.
  for(const [key,zh,en] of [
    ["pica","小脑后下动脉","posterior inferior cerebellar artery"],
    ["sca","小脑上动脉","superior cerebellar artery"],
    ["aca","大脑前动脉","anterior cerebral artery"],
    ["pcom","后交通动脉","posterior communicating artery"],
    ["ophthalmic","眼动脉","ophthalmic artery"],
    ["anterior-choroidal","脉络膜前动脉","anterior choroidal artery"],
  ])pair("artery",key,zh,en,artery,"head cerebral");
  for(const [side,label,s] of sides){
    const title=side+" posterior cerebral artery";
    add("artery","pca-"+s,label+"大脑后动脉",title,artery,"head cerebral "+side,[title,"precommunicating part of "+title]);
  }
  add("artery","mca-r","右大脑中动脉","right middle cerebral artery",artery,"head cerebral right");
  add("artery","acom","前交通动脉","anterior communicating artery",artery,"head cerebral");
  add("artery","spinal-anterior","脊髓前动脉起始段","origin of anterior spinal artery",artery,"neck cerebral",["right anterior spinal artery"]);
  add("artery","basilar","基底动脉及分支","basilar artery and branches",artery,"head cerebral",["basilar artery"]);
  for(const [id,zh,en,tag] of [
    ["carotid","颈总动脉","common carotid artery","neck"],["internal-carotid","颈内动脉","internal carotid artery","head"],
    ["vertebral","椎动脉","vertebral artery","neck"],["subclavian","锁骨下动脉","subclavian artery","chest"],
    ["thoracic","胸廓内动脉","internal thoracic artery","chest"],["brachial","肱动脉","brachial artery","arm"],
    ["radial","桡动脉","radial artery","forearm"],["ulnar","尺动脉","ulnar artery","forearm"],
    ["renal","肾动脉","renal artery","abdomen"],["iliac","髂总动脉","common iliac artery","pelvis"],
    ["external-iliac","髂外动脉","external iliac artery","pelvis"],["internal-iliac","髂内动脉","internal iliac artery","pelvis"],
    ["femoral","股动脉","femoral artery","leg"],["popliteal","腘动脉","popliteal artery","leg knee"],
    ["anterior-tibial","胫前动脉","anterior tibial artery","leg"],["posterior-tibial","胫后动脉","posterior tibial artery","leg"]
  ])pair("artery",id,zh,en,artery,tag);
  for(const [id,zh,en,tag] of [
    ["thoracic-aorta","胸主动脉","descending thoracic aorta","chest"],["abdominal-aorta","腹主动脉","abdominal aorta","abdomen"],
    ["aorta","主动脉","aorta","chest"],["brachiocephalic","头臂干","brachiocephalic artery","chest"],
    ["hepatic","肝总动脉","common hepatic artery","abdomen"],["celiac","腹腔干","celiac trunk","abdomen"],
    ["mesenteric","肠系膜上动脉","superior mesenteric artery","abdomen"],
  ])add("artery",id,zh,en,artery,tag);
  for(const [id,zh,en,tag] of [
    ["svc","上腔静脉","superior vena cava","chest"],["ivc","下腔静脉","inferior vena cava","abdomen"],
    ["portal","肝门静脉","hepatic portal vein","abdomen"],["azygos","奇静脉","azygos vein","chest"],
  ])add("vein",id,zh,en,vein,tag);
  for(const [id,zh,en,tag] of [
    ["brachiocephalic-vein","头臂静脉","brachiocephalic vein","chest"],["iliac-vein","髂总静脉","common iliac vein","pelvis"],
    ["external-iliac-vein","髂外静脉","external iliac vein","pelvis"],["cephalic","头静脉","cephalic vein","arm"],
    ["basilic","贵要静脉","basilic vein","arm"]
  ])pair("vein",id,zh,en,vein,tag);
  // The original hierarchy includes overlapping parent/child sets. Limit
  // the parent labels to the remaining pieces, never label a vein a heart.
  const exact={
    brain:["第四脑室","fourth ventricle"],cord:["脊髓中央管","central canal of spinal cord"],
    colon:["结肠带","taeniae coli"],"ventricle-r":["右心室腔与乳头肌","right ventricular cavity and papillary muscles"],
    "ventricle-l":["左心室腔与乳头肌","left ventricular cavity and papillary muscles"]
  };
  for(const [side,label,s] of sides){
    exact["eyeball-"+s]=[label+"晶状体悬韧带","suspensory ligament of "+side+" lens"];
    exact["eye-"+s]=[label+"眼外肌与泪道",side+" extraocular muscles and lacrimal passages"];
    exact["hemisphere-"+s]=[label+"大脑半球深部","subcortex of "+side+" cerebral hemisphere"];
  }
  exact["aorta"]=["降主动脉主干","descending aorta"];
  exact["coronary-sinus"]=["冠状静脉窦及属支","coronary sinus and tributaries"];
  for(const item of list)if(exact[item.id])[item.name,item.en]=exact[item.id];
  for(const item of list)if(item.system==="heart"&&/^(atrium|ventricle|coronary)-[rl]$/.test(item.id)){
    item.tags.push(item.id.endsWith("-r")?"right":"left");
  }
  list.find(item=>item.id==="marginal-vein").tags.push("right");
  return list;
}
