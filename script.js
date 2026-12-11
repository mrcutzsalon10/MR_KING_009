const intro=document.getElementById('intro');
function enter(){intro.classList.add('hidden');}
document.getElementById('enterBtn').addEventListener('click',enter);
document.getElementById('skipBtn').addEventListener('click',enter);
document.getElementById('menuBtn').addEventListener('click',()=>document.querySelector('.topbar').classList.toggle('nav-open'));
document.querySelectorAll('nav a').forEach(a=>a.addEventListener('click',()=>document.querySelector('.topbar').classList.remove('nav-open')));
document.getElementById('year').textContent=new Date().getFullYear();
