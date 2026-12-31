const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { tmpdir } = require('node:os')
const { execFileSync } = require('node:child_process')
const judge = require('../judge')

test(
  'regional jury protocols isolate stages, check answers and reject malformed output',
  { skip: process.env.VP_SANDBOX_TEST !== '1' },
  async (t) => {
    const dir = fs.mkdtempSync(path.join(tmpdir(), 'regional-test-'))
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
    const compile = (name, source) => {
      const input = path.join(dir, name + '.cpp')
      fs.writeFileSync(
        input,
        '#include <iostream>\n#include <fstream>\nusing namespace std;\nint main(int argc,char**argv){' +
          source +
          '}',
      )
      execFileSync('g++', ['-std=c++17', '-O2', input, '-o', path.join(dir, name)])
    }
    compile(
      'interactor',
      `
      int x,y; ifstream(argv[1])>>x;
      for(int i=0;i<10;i++){
        cout<<x<<endl;
        if(!(cin>>y)||y!=x+1){cerr<<"WA: invalid"; return 1;}
        x=y;
      }
      cout<<"end"<<endl;
      cin>>ws; if(!cin.eof()){cerr<<"WA: extra"; return 1;}
      cerr<<"AC";
    `,
    )
    compile(
      'glue',
      `
      int x,y; ifstream(argv[1])>>x;
      if(!(ifstream(argv[2])>>y)||x+1!=y){cout<<"WA: bad message";return 1;}
      cout<<"second "<<y<<endl;
    `,
    )
    compile(
      'check',
      `
      int x,y; ifstream(argv[3])>>x;
      if(!(ifstream(argv[2])>>y)||x!=y){cout<<"WA: wrong answer";return 1;}
      cout<<"AC";
    `,
    )
    fs.writeFileSync(path.join(dir, '0.in'), '17\n')
    fs.writeFileSync(path.join(dir, '0.out'), '19\n')
    const run = async (checker, code, status) => {
      const result = await judge('python', code, { limit: 2500 }, { dir, checker, cases: 1 })
      assert.equal(result.status, status, JSON.stringify(result))
    }
    await run('interactive', 'while (x:=input())!="end":print(int(x)+1,flush=True)', 'AC')
    await run('interactive', 'print(42,flush=True)', 'WA')
    await run('twice', 'x=input().split()\nprint(int(x[-1])+1)', 'AC')
    await run('twice', 'print(18)', 'WA')
    await run('twice', 'print(19)', 'WA')
    await run('custom', 'print(19)', 'AC')
    await run('custom', 'print(18)', 'WA')
  },
)
