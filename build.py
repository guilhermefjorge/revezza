from base64 import b64encode
from pathlib import Path
import re
p=Path(__file__).parent
source=(p/'base.html').read_text(encoding='utf-8-sig')
source=source.replace('<title>Compasso</title>','<title>Revezza · Escalas</title>')
source=source.replace("a.download='compasso-'", "a.download='revezza-'")
logo = "data:image/png;base64," + b64encode((p / "revezza-logo.png").read_bytes()).decode("ascii")
source = source.replace("</title>", '</title><link rel="icon" type="image/png" href="' + logo + '">', 1)
old_brand = '<div class="brand"><span class="mark" id="brandIcon"></span>Compasso</div>'
new_brand = '<div class="brand"><img class="brand-logo" src="' + logo + '" alt="" width="40" height="40"><span>Revezza</span></div>'
assert old_brand in source
source = source.replace(old_brand, new_brand, 1)
source = re.sub(r"^.*\$\('brandIcon'\)\.innerHTML=.*\n", "", source, flags=re.M)
source=source.replace('w.shifts.every(x=>str(x.name)&&time(x.start)&&time(x.end)&&x.start<x.end&&((x.bs===\'\'&&x.be===\'\')||(time(x.bs)&&time(x.be)&&x.start<=x.bs&&x.bs<x.be&&x.be<=x.end&&duration(x)>0)))', 'w.shifts.every(x=>str(x.name)&&validShift(x))')
source=source.replace('x.start<x.end&&Array.isArray(x.qty)', 'x.start!==x.end&&Array.isArray(x.qty)')
upgrade = (p/'revezza-core.js').read_text(encoding='utf-8')
views = (p/'revezza-views.js').read_text(encoding='utf-8')
operations = (p/'revezza-operations.js').read_text(encoding='utf-8')
source=source.replace('save();render();\n</script>', upgrade+'\n'+views+'\n'+operations+"\nif(db.demo===undefined)db.demo=!localStorage.getItem(key);\nsave();render();\n</script>")
styles = (p/'revezza.css').read_text(encoding='utf-8')+'\n'+(p/'revezza-operations.css').read_text(encoding='utf-8')
source=source.replace('<script>', '<style>'+styles+'</style>\n<script>',1)
(p/'index.html').write_text(source,encoding='utf-8')
print('Built Revezza:',len(source),'characters')
