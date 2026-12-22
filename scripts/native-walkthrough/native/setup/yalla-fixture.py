"""A synthetic school for Yalla's standard localhost preview. No course or student records are copied."""
from pathlib import Path
import hashlib, json, sys
root=Path(sys.argv[1])/'yalla-school'
src=root/'sources'
for d in (src/'originals',src/'receipts',root/'course'):d.mkdir(parents=True,exist_ok=True)
def write(path,obj):
    path.write_text(json.dumps(obj,indent=2)+'\n')
pages=[
('One clear cue','Give one instruction, then pause to allow a response.','Name the action first.','Which cue is easier to follow?',['Lift your hand.','Lift, turn, look up, then pause.']),
('Leave room to respond','Wait long enough for a learner to try the first direction.','Watch before adding another cue.','What comes after a cue?',['A pause for a response.','A second instruction immediately.'])]
objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [4 0 R 6 0 R] /Count 2 >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
for i,(title,body,tip,*_) in enumerate(pages):
    stream=f'BT /F1 14 Tf 44 745 Td (Teaching practice   /   Sample handout   /   {i+1}) Tj 0 -64 Td /F1 25 Tf ({title}) Tj 0 -45 Td /F1 14 Tf ({body}) Tj 0 -26 Td ({tip}) Tj ET\n'
    objects.extend([f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents {5+i*2} 0 R >>',f'<< /Length {len(stream)} >>\nstream\n{stream}endstream'])
out='%PDF-1.4\n'; offsets=[]
for i,obj in enumerate(objects):offsets.append(len(out));out+=f'{i+1} 0 obj\n{obj}\nendobj\n'
start=len(out)
out+=f'xref\n0 8\n0000000000 65535 f \n'+''.join(f'{n:010d} 00000 n \n' for n in offsets)+f'trailer\n<< /Root 1 0 R /Size 8 >>\nstartxref\n{start}\n%%EOF\n'
(src/'originals/handout.pdf').write_bytes(out.encode())
digest=hashlib.sha256(out.encode()).hexdigest()
source=dict(sourceId='handout',title='Teaching practice',role='Teaching handout',pageCount=2,sha256=digest)
write(src/'inventory.json',dict(capturedAt='2026-12-18T08:00:00Z',files=[]))
write(src/'source-index.json',dict(sources=[source]))
write(src/'receipts/handout.json',dict(id='handout',title='Teaching practice',actualBytes=len(out),localPath='originals/handout.pdf',mime_type='application/pdf',sha256=digest))
lessons=[]
for i,(title,body,tip,q,choices) in enumerate(pages):
    lessons.append(dict(id='cue-'+str(i+1),title=title,track='sequencing',estimatedMinutes=5,learningObjective=tip,explanation=body,takeaways=[tip],sourceRefs=[dict(sourceId='handout',sha256=digest,pages=[i+1])],mediaRefs=[],activity=dict(prompt='Write one sentence to use in your next class.'),knowledgeCheck=dict(question=q,choices=choices,correctChoiceIndex=0,answerExplanation=body),relatedLimbIds=[],relatedPoseIds=[],accuracyReviewIds=[],reviewState='draft'))
write(root/'course/learning-pack.json',dict(sources=[source],lessons=lessons))
