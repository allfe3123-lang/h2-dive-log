import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// flowType: 'pkce'
//  - 카카오/구글 소셜 로그인 후 `?code=...#/student` 형태로 돌아오면
//    supabase-js가 코드를 세션으로 바꾸고 URL에서 code만 지웁니다.
//    (해시 `#/student`는 그대로 남아 수강생 페이지가 유지됩니다)
export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    flowType: 'pkce',
    detectSessionInUrl: true,
  },
})
