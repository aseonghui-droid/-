# Slime Studio

웹캠 손 추적 기반의 2D satisfying 인터랙션 웹 앱입니다. MediaPipe Tasks Vision과 Canvas API를 사용해 약 10cm 크기의 투명한 젤 슬라임을 만질 수 있습니다.

## Run locally

이 폴더에서 로컬 서버를 실행합니다.

```bash
python -m http.server 4185 --bind 127.0.0.1
```

Then open:

```text
http://127.0.0.1:4185/
```

## Deployment

정적 GitHub Pages 앱입니다. npm 설치, 번들러, 빌드 단계, 프레임워크가 필요하지 않습니다.

외부 런타임 의존성은 jsDelivr에서 불러오는 MediaPipe Tasks Vision과 Google Storage의 공식 hand landmarker 모델뿐입니다. 카메라 접근에는 `localhost` 또는 HTTPS가 필요합니다.

## Controls

- `모드`: 엄지와 다른 손가락 끝을 맞대어 잡고 늘리는 투명 젤 슬라임, 주먹을 쥐어 부수는 왁뿌볼
- `강도`: Soft, Normal, Strong
- `Light/Dark`: 배경 테마
- `리셋`: 도형 다시 생성
- `전체 화면`: 전체 화면 전환

카메라는 화면에 표시되지 않으며 최대 두 손의 다섯 손가락 끝을 추적합니다. 슬라임 모드에서 도형 근처의 손을 쥐면 2~3개의 작은 슬라임으로 분열합니다. 카메라 시작 전에도 마우스나 터치로 기본적인 캔버스 물리를 체험할 수 있습니다.
