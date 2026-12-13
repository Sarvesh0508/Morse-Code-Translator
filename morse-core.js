(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.MorseCore=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){'use strict';
const morseMap = {
      'A': '.-', 'B': '-...', 'C': '-.-.', 'D': '-..', 'E': '.', 'F': '..-.',
      'G': '--.', 'H': '....', 'I': '..', 'J': '.---', 'K': '-.-', 'L': '.-..',
      'M': '--', 'N': '-.', 'O': '---', 'P': '.--.', 'Q': '--.-', 'R': '.-.',
      'S': '...', 'T': '-', 'U': '..-', 'V': '...-', 'W': '.--', 'X': '-..-',
      'Y': '-.--', 'Z': '--..', '1': '.----', '2': '..---', '3': '...--',
      '4': '....-', '5': '.....', '6': '-....', '7': '--...', '8': '---..',
      '9': '----.', '0': '-----',
      '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--',
      '/': '-..-.', '(': '-.--.', ')': '-.--.-', '&': '.-...', ':': '---...',
      ';': '-.-.-.', '=': '-...-', '+': '.-.-.', '-': '-....-', '_': '..--.-',
      '"': '.-..-.', '$': '...-..-', '@': '.--.-.', ' ': '/'
    };
const revMap=Object.fromEntries(Object.entries(morseMap).map(([k,v])=>[v,k]));
function isMorse(value){if(!value.trim())return false;return /^[.\\-\\s/]+$/.test(value.trim());}
function translateTextToMorse(value){return value.toUpperCase().split('').map(ch=>ch==='\\n'?'\\n':(morseMap[ch]||'')).filter((v,i,a)=>v!==''||a[i-1]==='\\n').join(' ');}
function translateMorseToText(value){return value.split('\\n').map(line=>line.trim().split(/\\s+/).map(symbol=>symbol==='/'?' ':(revMap[symbol]||'?')).join('')).join('\\n');}
function getMorseTimeline(value,speed){const wpm=Number(speed);if(!Number.isFinite(wpm)||wpm<=0)throw new RangeError('WPM must be positive');const dot=1.2/wpm,dash=dot*3,symbolGap=dot,letterGap=dot*3,wordGap=dot*7,timeline=[];let time=0;const letters=value.trim().split(/\\s+/).filter(Boolean);letters.forEach((letter,index)=>{if(letter==='/'){time+=wordGap-letterGap;return;}if(index>0&&letters[index-1]!=='/')time+=letterGap-symbolGap;for(const symbol of letter){if(symbol==='.'||symbol==='-'){const duration=symbol==='.'?dot:dash;timeline.push({time,duration});time+=duration+symbolGap;}}});return {timeline,totalDuration:time+0.3};}
return Object.freeze({morseMap,revMap,isMorse,translateTextToMorse,translateMorseToText,getMorseTimeline});});
