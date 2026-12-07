# 올리기 서버 설정 (처음 한 번, 10분)

사이트의 **전시 올리기** 페이지는 zip 을 이 작은 서버로 보냅니다. 서버는 비밀번호를 확인한 뒤 GitHub 에 대신 올려 줍니다.
비밀번호와 GitHub 토큰은 Cloudflare 안에만 저장되고, 이 레포나 사이트 어디에도 들어가지 않습니다.

무료 Cloudflare 계정 하나면 됩니다. 카드 등록은 필요 없습니다.

## 1. GitHub 토큰 만들기

1. GitHub 오른쪽 위 프로필 → **Settings** → 맨 아래 **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**
2. 이름은 `aaa-upload` 처럼 아무거나, 만료일은 길게 잡습니다. (만료되면 올리기가 멈추니 새로 만들어 3번의 `GITHUB_TOKEN` 만 바꿔 넣으면 됩니다)
3. **Repository access** → **Only select repositories** → `aaa-exhibition` 하나만 고릅니다.
4. **Permissions → Repository permissions** 에서 두 가지만 **Read and write** 로 바꿉니다.
   - **Contents**
   - **Actions**
5. **Generate token** 을 누르고 나온 `github_pat_…` 값을 복사해 둡니다. 이 화면을 닫으면 다시 볼 수 없습니다.

## 2. Cloudflare 에 서버 만들기

1. <https://dash.cloudflare.com> 에 가입하고 로그인합니다.
2. 왼쪽 메뉴 **Workers & Pages** → **Create** → **Start with Hello World!** (또는 Create Worker)
3. 이름을 `aaa-upload` 로 적고 **Deploy**.
4. **Edit code** 를 눌러 원래 있던 코드를 전부 지우고, 이 폴더의 [`worker.js`](worker.js) 내용을 통째로 붙여 넣은 뒤 **Deploy**.

## 3. 값 다섯 개 넣기

만든 Worker 의 **Settings → Variables and Secrets → Add** 에서 아래 다섯 개를 넣고 **Deploy** 합니다.

| 종류 | 이름 | 값 |
| --- | --- | --- |
| **Secret** | `UPLOAD_PASSWORD` | 정한 올리기 비밀번호. 직접 입력합니다 |
| **Secret** | `GITHUB_TOKEN` | 1번에서 복사한 `github_pat_…` |
| Text | `GITHUB_REPO` | `jeonsan-9/aaa-exhibition` |
| Text | `SITE_URL` | `https://jeonsan-9.github.io/aaa-exhibition` |
| Text | `ALLOWED_ORIGIN` | `https://jeonsan-9.github.io` |

비밀번호와 토큰은 꼭 **Secret** 으로 넣습니다. Secret 은 저장한 뒤에는 Cloudflare 화면에서도 다시 보이지 않습니다.

## 4. 사이트에 서버 주소 알려 주기

Worker 화면 위쪽에 `https://aaa-upload.<내계정>.workers.dev` 같은 주소가 나옵니다. 브라우저로 열어 `{"ok":true,…}` 가 보이면 정상입니다.

이 레포의 [`config.json`](../config.json) 을 연필 아이콘으로 열어 주소를 넣고 **Commit changes** 합니다.

```json
{
  "upload_url": "https://aaa-upload.내계정.workers.dev"
}
```

3분쯤 뒤부터 `https://jeonsan-9.github.io/aaa-exhibition/upload/` 에서 올릴 수 있고, 전시 맨 아래에 **전시 올리기** 링크가 생깁니다.

## 5. 투표와 방명록 켜기 (선택, 5분)

투표와 방명록은 Cloudflare 의 무료 데이터베이스(D1)에 저장됩니다. 계정은 그대로 쓰고 데이터베이스만 하나 만들어 연결합니다.

1. Cloudflare 왼쪽 메뉴 **Storage & Databases → D1 SQL Database → Create Database**. 이름은 `aaa-exhibition` 처럼 아무거나 적고 **Create**.
2. **Workers & Pages → aaa-upload → Settings → Bindings → Add → D1 database**.
   - **Variable name** 은 꼭 `DB` (대문자)
   - **D1 database** 는 방금 만든 것을 고르고 **Deploy**
3. **Edit code** 에서 코드를 전부 지우고 지금의 [`worker.js`](worker.js) 를 다시 통째로 붙여 넣은 뒤 **Deploy**. (표는 처음 쓸 때 알아서 만들어집니다)
4. 브라우저로 Worker 주소를 열어 `"votes":true` 가 보이면 켜진 것입니다.

켜지면 전시 사이트에서 작품을 크게 볼 때 **☆ 찜해 두기** 버튼이 생깁니다. 찜한 작품은 전시 맨 끝의 **투표** 구역에 모이고, 거기서 3점을 골라 한 번에 투표합니다. 그 아래에 방명록이 생깁니다.

- **결과 보기**: `https://jeonsan-9.github.io/aaa-exhibition/admin/` 에서 올리기 비밀번호를 넣으면 순위와 방명록이 나옵니다. 순위를 엑셀용 파일로 내려받을 수 있고, 투표 마감과 방명록 글 지우기도 여기서 합니다.
- **한 사람이 고를 수 있는 작품 수**: 기본 3점. 바꾸려면 **Variables and Secrets** 에 Text 로 `VOTE_PICKS` 를 넣습니다. (예: `1`)
- **중복 투표**: 로그인 없이 기기(브라우저)마다 한 번입니다. 투표한 뒤 **다시 고르기**로 바꾸면 새 표가 아니라 자기 표가 바뀝니다. 찜은 그 기기에만 저장되고 서버로 가지 않습니다. 다른 기기나 시크릿 창으로 또 투표하는 것까지는 막지 못합니다. 대신 한 곳(같은 와이파이)에서 한 전시에 20표가 넘으면 더 받지 않고, 결과 화면에 한 곳에서 몰린 표 수가 표시됩니다.
- **투표를 시작한 뒤에는** 작품의 제목, 이름, 사진 파일 이름을 바꾸지 않는 것이 좋습니다. 바꾸면 그 작품이 받은 표가 새 작품과 이어지지 않습니다. 순서를 바꾸거나 작품을 추가하는 것은 괜찮습니다.
- **투표에서 빠지는 작품**: `구분`에 `특별`이 들어간 전시실(특별 참가)은 찜·투표 버튼이 나오지 않고 순위에도 없습니다. 바꾸려면 양식의 전시정보 시트에 `투표 제외` 줄을 넣고 뺄 전시실 이름을 적습니다(쉼표로 여러 개). 전부 투표받으려면 `없음`이라고 적습니다.
- **방명록 글**은 누구나 바로 올릴 수 있고 바로 보입니다. 곤란한 글은 결과 화면에서 지웁니다.

## 작품 포스트잇 (댓글)

관람객이 작품마다 포스트잇(한마디)을 붙일 수 있습니다. 작품 양쪽 벽에 몇 장씩 붙어 보이고, 작품을 크게 보면 전부 보이며 거기서 붙입니다. 로그인 없이 누구나 바로 붙일 수 있고(같은 곳에서 1시간에 30장까지), 곤란한 것은 관리 페이지의 **작품 포스트잇**에서 지웁니다. 특별 참가 작품에도 붙일 수 있습니다.

이 기능은 2026-12-07 에 추가되어, 그 전에 붙여 넣은 코드로는 포스트잇이 보이지 않습니다(전시는 그대로 잘 보입니다). 지금의 [`worker.js`](worker.js) 를 다시 붙여 넣고 **Deploy** 하면 됩니다. Worker 주소를 열었을 때 `"comments":true` 가 보이면 켜진 것입니다. 데이터베이스(D1) 설정은 그대로 쓰고, 표는 처음 쓸 때 알아서 만들어집니다.

## 조회수

관리 페이지의 **조회수**에서 전시 방문 수, 방문한 사람 수(기기 기준), 최근 14일 방문, 작품별로 크게 본 횟수를 볼 수 있습니다. 같은 브라우저 창에서 새로고침한 것은 한 번으로 셉니다. 이것도 지금의 `worker.js` 를 붙여 넣어야 세기 시작하고(`"views":true`), 그 전 방문은 남아 있지 않습니다.

## 배경음악

전시에 들어오면 음악이 바로 나옵니다. 브라우저가 소리 있는 자동재생을 막으면 화면을 처음 누르는 순간 나옵니다. 왼쪽 아래 **음악 끄기**로 끄면 그 기기에서는 다시 켤 때까지 자동으로 나오지 않습니다.

## 전시 지우기

관리 페이지(`/admin/`)에서 비밀번호를 넣고 지울 전시를 고른 뒤, 맨 아래 **이 전시 지우기**에 전시 이름을 그대로 적고 **지우기**를 누릅니다. 올렸던 zip(릴리스)과 레포 `inbox/` 의 zip 이 함께 지워지고 3분쯤 뒤 사이트에서 사라집니다. 되돌릴 수 없으니 원본은 따로 보관하세요. 받은 표, 방명록, 포스트잇은 데이터베이스에 남습니다.

이 기능은 2026-12-07 에 추가되어, 그 전에 Cloudflare 에 붙여 넣은 코드로는 동작하지 않습니다. 지금의 [`worker.js`](worker.js) 를 다시 붙여 넣고 **Deploy** 하면 됩니다. Worker 주소를 열었을 때 `"delete":true` 가 보이면 켜진 것입니다.

## 알아 둘 것

- **비밀번호 바꾸기**: Cloudflare 에서 `UPLOAD_PASSWORD` 값만 새로 넣으면 됩니다.
- **틀린 비밀번호 막기**: 같은 곳에서 10분에 5번, 전체로 1시간에 30번 틀리면 한동안 막습니다. 다만 서버 메모리에 세는 간단한 장치라 완벽하지는 않습니다. 숫자 네 자리보다는 글자를 섞은 긴 비밀번호가 안전합니다.
- **비밀번호를 아는 사람은** 새 전시를 올릴 수 있고, 같은 이름으로 올려 기존 전시를 바꿀 수도 있습니다. 믿을 수 있는 사람에게만 알려 주세요. 바뀌기 전 zip 은 남지 않으니 원본은 따로 보관합니다.
- **크기**: zip 하나에 95MB 까지입니다. 더 크면 메인 안내서의 Releases 방법을 씁니다.
- 올린 zip 은 레포의 **Releases** 에 전시 이름으로 쌓입니다. 전시를 없애려면 그 릴리스를 지우고 Actions 에서 "전시 사이트 만들기" 를 다시 실행합니다.
