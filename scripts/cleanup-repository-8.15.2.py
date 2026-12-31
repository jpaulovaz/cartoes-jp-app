#!/usr/bin/env python3
"""AcerttaPay 8.15.2: remover somente artefatos historicos conhecidos.

Por padrao, SOMENTE LEITURA. Nao executa SQL, nao acessa o app ou .env.
Uso: python3 scripts/cleanup-repository-8.15.2.py [--dry-run|--execute --confirm LIMPAR_8_15_2]
"""
from __future__ import annotations

import argparse
import datetime
import hashlib
import json
import os
import pathlib
import sys
import zipfile
from collections import Counter

ROOT = pathlib.Path(__file__).resolve().parent.parent
VERSION = "8.15.2"
CONFIRMATION = "LIMPAR_8_15_2"

# Allowlist de nomes E SHA-256 dos arquivos incluidos na baseline consolidada 8.15.1.
# Nenhuma alteracao dinamica de caminho, mascara/wildcard, rm -rf ou exclusao de diretorios.
# Os hashes impedem que um arquivo modificado seja confundido com residuo historico.
MANIFEST = {
  "DELETE_FILES_7.0.0.txt": "fc3e75e754876aa964d6bc297320456d6025a5c16a4075ef9b4bc2c7e9fa7793",
  "DELETE_FILES_8.0.23.txt": "c512b6abfe34433828dc3e8aca616d1ccfb94e1125cba00a86a65690cbcc71c8",
  "DELETE_FILES_8.0.79.txt": "52c7ff7daaaa0b867296462957cbb3f1c45a945dc8aeec3636bdf204fa3b5553",
  "DELETE_FILES_8.1.5.txt": "fbe3cf003d4ad5b77f62c1260d99c0b0d916f5b72f1da65093d8deb45a378d2c",
  "DELETE_FILES_8.10.0.txt": "068851f67731b142017ed007a7f3052a96b1adb9318a3c95c18d4dbff154b779",
  "DELETE_FILES_8.10.1.txt": "21a17eecc083c4f2835a833456b206b5a41286fc7a29e41742a95d7b36ec7222",
  "DELETE_FILES_8.10.2.txt": "fff4a2c93d71d5d7cbddfe61d7fe7bcc63a6e4b46f20bf08a3ba45b1d1a864bc",
  "DELETE_FILES_8.11.0.txt": "93281dfabcc9bc750a2405ea79924d6617403a049b3504a88bb68093316ce2ed",
  "DELETE_FILES_8.11.1.txt": "ba8b0ad30bfab1dc13fbcb142e741977c7e20e8e3183bafeaf75db1f0b5cb0f6",
  "DELETE_FILES_8.12.0.txt": "d47de3ae574b0729c8aff8eb3f980e8420e7a3dcc738463d131e73be719db74e",
  "DELETE_FILES_8.12.1.txt": "5a40d25bc0475ccc19ab13d01704aa57e0cdf2e5f50c3cbe07e1196bf15ec2ff",
  "DELETE_FILES_8.13.0.txt": "ed1ed886260149a69e2f27b894649e0a3dadd26ca951a245ade64e71a237b79a",
  "DELETE_FILES_8.13.1.txt": "68e0fc9a8c24f355947553bd08b6a3768246899d0c759b47e88f5fa453b44c79",
  "DELETE_FILES_8.13.2.txt": "9bd0d0d7ad42a8822b76cd151ea816f4e8ec05ab33a2d16f2180fe8627f31d65",
  "DELETE_FILES_8.4.3.txt": "fd5b1e7a853fa0ce123480e5ea24df64530bb835229411835ee0f0bc60175baa",
  "docs/CONTINUIDADE_8.10.0.md": "0d3906349395b8e0aa90cd6410dd545a12d553445e3b244a57550e6a3450e192",
  "docs/CONTINUIDADE_8.10.1.md": "ea959ebfa12013d041b24490007e51fed6b7a7b0e8197ab90788121736fa72ce",
  "docs/CONTINUIDADE_8.10.2.md": "d6dafb39309ae709fee960e5cc3706230a81dce663296cb7c061af7ac9e6fac9",
  "docs/CONTINUIDADE_8.11.0.md": "201327642bb018e569ed3ff01acc06d065969d833c5342c637100ca8139463dd",
  "docs/CONTINUIDADE_8.11.1.md": "4f766ce9acdea4ccfdce39352a80875299d4717320b82de84ac13893a563be1c",
  "docs/CONTINUIDADE_8.12.0.md": "9326658f2767c54fa383d49700c7e6f3a3f09ae48692109b30416bb08b5fa38a",
  "docs/CONTINUIDADE_8.12.1.md": "f4ac3d52c710be181e6c6d7b79fede48f5701a50717a2e4b495fe23462b56dee",
  "docs/CONTINUIDADE_8.13.0.md": "cd9e42598d76eba4d2892d21d908d0b664b65521869ea9a84682140e51abc8a6",
  "docs/CONTINUIDADE_8.13.1.md": "1c1a004a1f593ed8accbb5a78db1384f7666182b581651f57c3006c6ca008884",
  "docs/CONTINUIDADE_8.13.2.md": "b859f94599a585cbc4b48f3a5e60fdc543c1d22b013763b9f8a02a2005659d60",
  "docs/CONTINUIDADE_8.14.1.md": "1a56922cf7a264094d59eb1466afb6b0e7c1300acbd099a5c4f4a0efee5c4230",
  "docs/CONTINUIDADE_8.14.2.md": "cbf0c92bc60017ff61395327fe8801429ffe9aa31e483251a7063d0262f882aa",
  "docs/CONTINUIDADE_8.14.3.md": "fb8d6cec8bdb9637c8fc5dc157a5d9d3c40e93a13c9a73e8865d4137da662b92",
  "docs/CONTINUIDADE_8.14.4.md": "cc72b518e736fdc0c9b774eafcb64680d0efffe68ee0e5458c7fa0f8b6f2102e",
  "docs/CONTINUIDADE_8.2.9.md": "4a205506aac7eb5cb7c969e05099a9a2e02dce10b8b0c816cf6fed081d45b3d7",
  "docs/CONTINUIDADE_8.3.0.md": "9f03b11390707e80ba411cc94418017f16aef5c3fcb14960077ee8de04b33302",
  "docs/CONTINUIDADE_8.3.1.md": "af0da53832de68114d12eba959781b88f44044502813bc40b19bae20c354d9d7",
  "docs/CONTINUIDADE_8.3.2.md": "06756609c4e1e489afc689c0800f0f73977433f710516860f97df0f8d02f93f5",
  "docs/CONTINUIDADE_8.3.3.md": "c3e2bc2182086246d0105f2bdf7079f0f7a09587e56198354929d63206cb0919",
  "docs/CONTINUIDADE_8.3.4.md": "3beb13be5530711a5f366774213f1a6a3d4f8572a3dc64a3267b1bfdfe149926",
  "docs/CONTINUIDADE_8.3.5.md": "d1212fbdc9445976feefa4b379ce58ae82c76fa5d698dab991e547064b33c602",
  "docs/CONTINUIDADE_8.3.6.md": "08a8ed73b29d93ca9dc758ff12b3707d7dd068b32850be1d4b4121945b1921ae",
  "docs/CONTINUIDADE_8.3.7.md": "f363eb1db591aef9606e66fa8858f64aced98836467b1a1db1e52f1492ad29f4",
  "docs/CONTINUIDADE_8.3.8.md": "479c03a62a918824d0fcd2660f8a3f44a0c32fec3a8955e678f258f7f357dd5d",
  "docs/CONTINUIDADE_8.4.0.md": "4c5042a0cc68f4cb3b49bf224fea32c8ad22eb257c04500b882337155092d35a",
  "docs/CONTINUIDADE_8.4.1.md": "c98c887dc408d757f67b285917797e35c8b3d1827f7dc49c7795b5af7792d7c3",
  "docs/CONTINUIDADE_8.4.2.md": "3646dd56ba6ccf7025965313c2a79b112eb16320da84f2393219fbc6f33992e5",
  "docs/CONTINUIDADE_8.4.3.md": "66f0c0d2c4a4f5b32170fbd5d68285b673ef89ac15c6a5f4dc7da6a662eb0828",
  "docs/CONTINUIDADE_8.4.4.md": "0be3e9e75bd06e994fae9051ea753df992fc3459f47b6f5c628bc0753bf42da0",
  "docs/CONTINUIDADE_8.4.5.md": "b3c02f90d63a4dac558b9bd28a145568d6e7513ed7aad520e7405f54ee2ebd27",
  "docs/CONTINUIDADE_8.5.0.md": "773816760678da4f536c8b341fe9c0599738c77d6395cf6b11b367f984b726d8",
  "docs/CONTINUIDADE_8.5.1.md": "4c10c33515dd67380882ca0658d9a8171b1bd3dcc60b4888280400dd38789022",
  "docs/CONTINUIDADE_8.6.0.md": "572ea8adbd8f89279a992e72394e6f00607f920524a3cc2d1f5b2a5995493ae6",
  "docs/CONTINUIDADE_8.6.1.md": "3f5a648f6edce580ea7d7fbb04019a4bc6a9951b91d797ed872997747bb2e668",
  "docs/CONTINUIDADE_8.7.0.md": "c60ef39a9e8472886847284bd7d0a9eb579758aeb34e69defcca9aa63fbc84d3",
  "docs/CONTINUIDADE_8.8.0.md": "ef3a671050605eedd00385fb650f6ab24b943b37d3a0f3a23f212ecd4004fe29",
  "docs/CONTINUIDADE_8.8.1.md": "c8f133338eee17fc9b28a517adebc6ff98545f570557015e265ffca7889027a4",
  "docs/CONTINUIDADE_8.9.0.md": "bcbba8379b107545cf62f5ecbae7b808da760d09445096b40a3ac288f2fc8c09",
  "docs/CONTINUIDADE_FORMULARIOS_8.2.2.md": "13cd0059a17c885bbb6df3b982d26bf800c9d17b5b786fbe1ef17a10107f3ff4",
  "docs/CONTINUIDADE_FORMULARIOS_8.2.3.md": "2787ddb1d213e4befa6aeb341041c3b140e51970225fd304b61f24427a11d9e3",
  "docs/CONTINUIDADE_FORMULARIOS_8.2.4.md": "02fc95c0eba4c78e8e20b6b91485f035c21fbb55b63bbc18eaac99fff325a932",
  "docs/CONTINUIDADE_FORMULARIOS_8.2.5.md": "ba892a4154529b6e88703da42314ecd2b1edb9ed02fa22e14fec1877972a888d",
  "docs/CONTINUIDADE_FORMULARIOS_8.2.6.md": "e502f4ffa5008600575c8d1a714e408aeb6b2297dcf368a9d5857c37cfd95b4a",
  "docs/CONTINUIDADE_FORMULARIOS_8.2.7.md": "e15293fb1b8f98f3fc8b05b15cd636955b68452191d253705f54a8cb3c7785c3",
  "docs/CONTINUIDADE_NOVO_CONTROLE_FINANCEIRO_8.2.0.md": "5ae3c62e9be7e1cc7415ccd0438691d09c1c4e1a8f6cbe19c9905983cb52f7e3",
  "docs/CONTINUIDADE_NOVO_CONTROLE_FINANCEIRO_8.2.1.md": "aa8716275e021617696273b599ed68a7bc440a38bfb5ddfd13cd83c78c8aad65",
  "docs/CONTINUIDADE_PWA_8.2.8.md": "ea4b2750001c8cb94b4e55ee26217dbccae57097b4bcb5bdb2bc591680625d89",
  "docs/releases/7.13.1.md": "b849cd400cd4e50d461d4370e70281832f3fd86beaca9aa0ff24e64057bb4e7d",
  "docs/releases/7.14.0.md": "94ef01172f383e517093e4b49d536ac15fba33ebefe228426ff338a3133dbacd",
  "docs/releases/7.14.1.md": "67284713492b6383a54b50422f1cf2c386abca420db7f76967341d76e76d445d",
  "docs/releases/7.14.2.md": "3a27bed75bdf93a2ec2bbda13e90c292936ca6eaf3bbb12b70b5ea04165fcacf",
  "docs/releases/7.14.3.md": "39ab76c50e1e2089708a24feaab444c93f0c8a8e0665ff36a3c7fe48f0f23398",
  "docs/releases/7.14.5.md": "14c2ea8cf8e13919429f68cfb3791c36a00800b590308c4206d876c6d93b32fa",
  "docs/releases/7.14.6.md": "548a371d46690fa00db54d3ab11b91c476f0925ec7786f06a2a2015c9054864e",
  "docs/releases/7.16.0.md": "93d49b1d58b6d0b6046f43e473c6d8f4325616b25bcea6ae6c4b5f75b227aa06",
  "docs/releases/7.16.1.md": "4744f1726af60b2454a1634f98de62d7dcc20116219e1ec578696b61c84d0cf7",
  "docs/releases/8.0.0.md": "d5da73a2613f0084aa524048ebc7b966639bc53ab8bd22a2b04e4a5fc88d8d00",
  "docs/releases/8.0.1.md": "acf3d2017a94c099732991d2f35deec552a38b7566d06649c362923bfcdecbf8",
  "docs/releases/8.0.10.md": "2271898690e7338fefdea42f46099c51343af35a73db09312727df462d4df10d",
  "docs/releases/8.0.11.md": "591c7c87db5b187596aa9d03abc95c11a53a8d3ea9750b9222dc93090d5e3fc9",
  "docs/releases/8.0.12.md": "ef07054da6a5def7a71284464db588395238c62db7f21b4b67637d87265638ee",
  "docs/releases/8.0.13.md": "c75825a8ff97229b33c0a76798b4b5e9256080d100767384c0ee575fa276f278",
  "docs/releases/8.0.14.md": "cd1671c16bf1cde312e65b86c284e9a9ebcd1111a818309bc135b8ee751e1396",
  "docs/releases/8.0.15.md": "d63e993c90dab10f3a1bf06bea15efb1b76fc6ad3421fd259512766b1e9b2cbb",
  "docs/releases/8.0.16.md": "2f97c89431b11c3c142444fcbe0c56fd0df955aa0536cc7c0dab5bb3236a38ec",
  "docs/releases/8.0.17.md": "ba60f221eb2e70163368620721b23f4113983cb11c958c3e99b45200136752f8",
  "docs/releases/8.0.18.md": "5dc322106409c14457468c2302a55e561dc2f7e29a45db546392ec32c1f2921e",
  "docs/releases/8.0.19.md": "f77834dfbac95143fcae7b8650d491cc199c4f17ead748a35c54149e7eafd9a9",
  "docs/releases/8.0.2.md": "5f3f92e7616a5299617fdf67c759ca897088a0dbbbb3ddb41d0f3c6854fc682a",
  "docs/releases/8.0.20.md": "5dc3ea86c4f1be009a2c68cb909a95987ace3d7a16c3aec8022ea42c32fdfce7",
  "docs/releases/8.0.21.md": "0f9ea4e6c58f30670111581b20d3503222127bceb858f86ad597611ba9d70b99",
  "docs/releases/8.0.22.md": "878c49fbe39b112886a6900f86cd03d6ce2d3a68a4d81c3555220228ce36fa9f",
  "docs/releases/8.0.23.md": "980db5f5a8d1a0aa7b92c64d74293521e50c636b1ca0e200e450dbc9fde5a7bc",
  "docs/releases/8.0.24.md": "f83efdfee2f5a8ea42d836f25e3982bd641be9977da54be65dd5bb820c7b424e",
  "docs/releases/8.0.25.md": "ebe7cdc975f2c59bbe98e63c3f387c27ae21ec2529e537e6cc903b953e7ecc42",
  "docs/releases/8.0.26.md": "eb6df45731d52ab2a5aadc7bf73569fef35901c35dae2ecd5600759beb7e478b",
  "docs/releases/8.0.27.md": "ade410ff21e9474fe235dd7de02efd6ff05f0cbc9175ff7fd271cd6fd1f2edee",
  "docs/releases/8.0.28.md": "4a2647e4d97624eebfd1cb6a07af6dd0269429eb20963994c9ff5fab09cc7068",
  "docs/releases/8.0.29.md": "cded240d8cfa4528afb27af9e1683148a336fd22b46a22276d0c1b2ec104fc29",
  "docs/releases/8.0.3.md": "d5a7b83681a237504d8ebc2cf8d238d2fc395378f39bf7592c8959d234cd1bda",
  "docs/releases/8.0.30.md": "905e6db0bf1357cbd0cbf06374db5db5284679dead497a7a8c3b2fcf4aae3adb",
  "docs/releases/8.0.31.md": "5e58a78f03529dbe4ff59e3b6fb1e3869d4f4c69771f5e931235bcf92eaa8b85",
  "docs/releases/8.0.33.md": "11863f0f0482da1a76ec001fed9d2cb3e5b818210261dfd8021e08db932fc417",
  "docs/releases/8.0.34.md": "33ae8e3417e9aa7bcd598c22e221b4a43b307c4a732605f1c55715cd8ee73684",
  "docs/releases/8.0.35.md": "beb15091c52e73acbb6427956ea7735105af05b2c454f371340cd00cc4541a2e",
  "docs/releases/8.0.36.md": "aeb71b142e141708e63f231218bf2aacabd7bfed36331c365684af554f3e8084",
  "docs/releases/8.0.37.md": "25fb07d9698e450d998768b68d27b6007c212aef906826d073e7e65edcca98a0",
  "docs/releases/8.0.38.md": "842eb7d375604abc78aadd9a2e3f74893c92f110967b4cf49200b7cd9fdec884",
  "docs/releases/8.0.39.md": "9a5790607f81f163692d64e775fc7def5cb740fabf7286f8987304548a5d099e",
  "docs/releases/8.0.4.md": "cb31a02f6bc0ad5e0871fe6ac0d0bef85cfe2cf8fb6d6631bd99174cdcc641b2",
  "docs/releases/8.0.40.md": "be6f0fc52bc16524ee919c6c9684fe32eb34dd7e29892ee500d497a92ddfcbb5",
  "docs/releases/8.0.41.md": "2c5b455c9f02d4d2b494a174bd0ddc1e7bf426db3b06832973663c0ff82ce9c5",
  "docs/releases/8.0.42.md": "a1aa0aa13fb42536209865bf3ae1b009306d9c32d63c425572cd9f0e06bd937c",
  "docs/releases/8.0.43.md": "f742b26701b9b6802ec82a7b35de614a78f4d23d857fcef1ad4329d4c23853de",
  "docs/releases/8.0.44.md": "36be33b16b3d74a1e1f8a9e79b2c05b84f4a29c7b069ba5e7c6385c67c469630",
  "docs/releases/8.0.45.md": "600081de11117959dc9dd9a733b61989e1769a245bd1fa1d11608b7cf871aa96",
  "docs/releases/8.0.46.md": "82f5ad3a73f8d9e04d87fac74f3ad2ab7dcf348ded5fa75a9c4a3045c3d2202a",
  "docs/releases/8.0.47.md": "e435871d446601a55bf13dcaf253f404dcfc3e0b7af5da86768bf7285d505eaf",
  "docs/releases/8.0.48.md": "746602589518df6c4d33f9d59b0aa99a9a8ff4930ecdec7fc43067129f6231a4",
  "docs/releases/8.0.49.md": "4e147d59f0195d913bf2bbbfbfd33dddaa33d0d83ab422db8164eed9481e6274",
  "docs/releases/8.0.5.md": "08434ca3550b5d1abd4964e56e47893230f22c435e4af57bdad41181ec5fd42d",
  "docs/releases/8.0.50.md": "7da54e6a749c49964227a8440791ef5a495d23581a561b1391636538b11b26cc",
  "docs/releases/8.0.51.md": "db432c1173cde3e9c28a6bec36d58497e10957e4a7d7b7f0cf433ac95fda0182",
  "docs/releases/8.0.52.md": "a48ed30230e773949844490bf1559e908ae62651a15816af4b755bfc3bbfc6a1",
  "docs/releases/8.0.53.md": "c75f62c1051c5a9202d6e6eff503dcce6d849d1ff3019c760b1f86835ee4467b",
  "docs/releases/8.0.54.md": "af6e686c3cb6b9cd43f2b1c4222656e48b7fc2bba9754386934e3351e3e9cd12",
  "docs/releases/8.0.55.md": "96bc3684f0d5f737ff0e63891a649560a0fe2d0c69dd7489b905c4a904d20f18",
  "docs/releases/8.0.56.md": "0859ba7f25b5ec80e5a25f99095c6e7b596501dfeab6304a7411c8fb2b80e914",
  "docs/releases/8.0.57.md": "e96065d8278e022ed0a95f0e61e727f60d0b5e7db62be946c8c54db5e2dab287",
  "docs/releases/8.0.58.md": "ca43334175fb697abeb3baffe39675b37b4c0174649c1e92eca37d250749e276",
  "docs/releases/8.0.59.md": "58b6d8c627c1afe3e7e6704b949da3ddf744ad096e91e3f24e15cb6526df32c3",
  "docs/releases/8.0.6.md": "c0c051fbf40d2e35a077f79f4faa4d87af598afc058a94babbae72ae58cc5779",
  "docs/releases/8.0.60.md": "69b4082e3c1f24add22a862bc500c3cce49bb9b045fd431dbe261c7c08ca2f74",
  "docs/releases/8.0.61.md": "18632e6b45c62caabf9f7c2766ccc165b250189ea3bdf3b3d21291b31c5ada32",
  "docs/releases/8.0.62.md": "50f6b6fbb8d863ce6dd5ae59848ce895ed0eeba7aa772da07895d4834de878f6",
  "docs/releases/8.0.63.md": "e9e10d0751b2aad9bf0ccaa409cef1770b996a15b756c57402c792c23e3f5bd3",
  "docs/releases/8.0.64.md": "8c59793d1829e7f92b94401cbe25e1a47bd11cad2bd4e6a0cfa60d5c86fb585d",
  "docs/releases/8.0.65.md": "9082c28a0e078813d9b10becc79893385df7fa360ecf5611d42a6d0036304cb2",
  "docs/releases/8.0.66.md": "621c37d0d155dd840218bc5938055b0226f1725daf24dc0d96ce78f8ce2ac575",
  "docs/releases/8.0.67.md": "09205a666961b5bdb6764cb2008848d3b58ee98ec2287e7eb3efad39a0172e74",
  "docs/releases/8.0.68.md": "46dfa2bd01f526170a89933ce00941a57a290ddbe5f01ba6a53af24b897f6cba",
  "docs/releases/8.0.69.md": "d85df9b785c57be8ffcdcf54fb0ba8dc1bed1ac5eec9fceb6af6a09491c68964",
  "docs/releases/8.0.7.md": "86f311b6b7f4864214191e732a56c5cccaefdfe15369cf6fb2865ae8ebb7a1f3",
  "docs/releases/8.0.70.md": "b5c596819740dc4e52b4f3c9da4ffdbb7e4ff47f72ff88cb492f6f4e947f74a4",
  "docs/releases/8.0.71.md": "140c27aef44ae8e95904ad5de10906c6811efd56eea0420604c7c964ead0ea43",
  "docs/releases/8.0.72.md": "9216b5600fc942a40a382da92a4dca4c3380361c6a9b6f73582f579be0e2f965",
  "docs/releases/8.0.73.md": "07b728f0dc7aa27281aff3751cce6ff297f58710c49251397e8d11b70b489369",
  "docs/releases/8.0.74.md": "e4f36f7478eda2e75a1ced5808ea6b8dd7cf222d5b46813695f635afeb07c1b1",
  "docs/releases/8.0.75.md": "89289d22a0142dceb9398acbee93d4dbdd4080fbbdc0c3e452ed71fb9fda73b2",
  "docs/releases/8.0.76.md": "9e7e8dd6e2829c82397e501d2151cb07edd5c7ebb8a91c91e676e71d5dfe2f67",
  "docs/releases/8.0.77.md": "b19ff0a0b0fc6d423661025d90e7ee56c6da0d0b7f9f2885bc69aece15d994ac",
  "docs/releases/8.0.78.md": "5c4ab549bbbcbc78a057d7ab33c13bbe224a37ce3cb3d9dc97f25fac6d231544",
  "docs/releases/8.0.79.md": "dfc39cd1d90a8ad770a8949f642a78e2b226b5db3ce22ac3ca9ecfdb26404b5e",
  "docs/releases/8.0.8.md": "05ef2f438656de57192c9a6aace23a2b5df04418841eeeba69ea27266ebaef77",
  "docs/releases/8.0.80.md": "c008278ea400ef6b3b9cf7deb4f89d89f5629e532801a20c4aa121ada6a90566",
  "docs/releases/8.0.81.md": "999b5ab9b5afd45e16fb242967930a46b86f3e41fdf049676b2b2b1c62cc68ae",
  "docs/releases/8.0.82.md": "3fde936f39d551b023cd5462f62edb309b9546479ca7f32bdc42e57e7a49cec3",
  "docs/releases/8.0.85.md": "21bed49ac8a4888cd3c1bf2ce337ca6bd35b988ae4dd1f9202ca5efe3af2f85f",
  "docs/releases/8.0.86.md": "5bf1de2586a210e99a5b38230494c2bcb859e92710afeec3698d8cb4bc48c175",
  "docs/releases/8.0.9.md": "b67eef8eb7e64860e1ac0712559ce2d8cdedfa70fc3db4745bcf331f5e17db93",
  "docs/releases/8.1.0.md": "c14458dbb0d5ca4f425ef72ee5ecc8181eebc997e6ce0a35ab5bc3f41a9043ec",
  "docs/releases/8.1.1.md": "98e6b7aad7b08ebdabd047c32058eb565d8490677fe5fede9cdd18c93ca01710",
  "docs/releases/8.1.2.md": "6ba9654b6aa8fdc1e16302634d7bdb684b860178914d74f86b2c006f0156b5c4",
  "docs/releases/8.1.3.md": "ac2244d2cef1638211144935d69c0dbe6f2a7862561e2006643a1c4059273363",
  "docs/releases/8.1.4.md": "2c5872e8138c9ae0d6f70b47e234ba1de559b3ffed1980d0e20047d94b00422f",
  "docs/releases/8.1.5.md": "a1b4e2936c310464bc5948792578069c7485f7ee34555224c3ad6650ba44e3e7",
  "docs/releases/8.10.0.md": "9177d8e2a4488a969eb425f67600cfb24f15c593c537e3323b51e613dbcc46d2",
  "docs/releases/8.10.1.md": "8bad0fc711ac93eafdcfdf38543c8376861fdd2c54095ec0bed3b4034d37d1a9",
  "docs/releases/8.10.2.md": "52ce689361dfdab437ba47eed092409fe5ec34733d75520f6f95aa7651144de5",
  "docs/releases/8.11.0.md": "1bed7f6dfec68ff8f159b2815c42aebd31b521479a4f8d213268f149deff6db8",
  "docs/releases/8.11.1.md": "3f624f112af79c570d1cbc56e400a4955e34e7b21140a75101d2e651c5ae891d",
  "docs/releases/8.12.0.md": "8fb49d12e634463dbee53dc955920d55b501a451408dbf90de322692e93657e4",
  "docs/releases/8.12.1.md": "4e94549eceec007be05f500261323f883d9b7ff622602348c8ec9a577edb3d03",
  "docs/releases/8.2.0-validacao.md": "8c89fe3b6f31b31e11f9d06ae881e04b55de2aa0a97c9fa4289c4a3f523e7e8a",
  "docs/releases/8.2.0.md": "1ce30eac506c89e628873b95a2d7a073c42f9e9614ec5cd9ae0e06073e704523",
  "docs/releases/8.2.1.md": "9a918e7489f5b92b54dd3d959ced05578a5352ac7a878ce876107f52b148065c",
  "docs/releases/8.2.2.md": "56bf7696f04e8bf7eed77f2253e208f045f5ecf71bdba9dc06cfdcf4d68852f0",
  "docs/releases/8.2.3.md": "babf49dca37cc51cec01f7f0e5061f8712099b66f7d497fd98a61a8abda0ce8b",
  "docs/releases/8.2.4.md": "4d91f0464bfe08844e52b059fc0cfa3ec8842c4882623d26c1e6bf3e0a9672b2",
  "docs/releases/8.2.5.md": "7afb12918efeabee020e069e40c23e413f2037095c00512007d8bd96f14b570c",
  "docs/releases/8.2.6.md": "089b0b467b67467bce0acd9cc39a46810139a17ec1052c962e4ea1f15ec895a4",
  "docs/releases/8.2.7.md": "dfd4bc1d61f66db3289eadd87d6638d97969eff4adf216e5f5384d028430f089",
  "docs/releases/8.2.8.md": "9a9c92ca75c521802d4db8024813c6fcb71dba9201f3d9e7ac722adc873e8390",
  "docs/releases/8.2.9.md": "8251a53d24a3c9fe5f35c8871adc990f785b41b3c5ac40b97366d507b3145112",
  "docs/releases/8.3.0-editorial-map.json": "baef1eca6a103c36f7e4c8ae527d8ad4cdee15c32b678790dd147e1fbf89210f",
  "docs/releases/8.3.0.md": "4281c67fd7b0ab55bd25a6fd16d9e41a9c7cc9fdc4a752452e7bd3eb1ebc06c2",
  "docs/releases/8.3.1.md": "489c91790d64a695db90c1a00af2e704822ec458a0dff3c55b6132dd4f091777",
  "docs/releases/8.3.2.md": "0fb98305ddb4e5e23cb136ad0eeda55b4b22ce7cc09ed6474f9e6566c7459cd9",
  "docs/releases/8.3.3.md": "c56b81955f85a4122e8f9e382185cb8e1b4fd48d6a038c6d1c71f76a3583b7e2",
  "docs/releases/8.3.4.md": "fc98523836a80ad6c527e9857ff333b4fdf6d10555190473a68113341e5af58e",
  "docs/releases/8.3.5.md": "164fd306b9611fc1bf9a3556eda97e7e7bac0c5b3e3742bdab88c1059c10056a",
  "docs/releases/8.3.6.md": "2f11feee8923933a7d9f1259f1ea474d8d6f5aca932adfd7662514ea920cf964",
  "docs/releases/8.3.7.md": "5718438b98b63dffb7abfb60756b2fb64fa288da2048b04c20c0e657e1d1477e",
  "docs/releases/8.3.8.md": "15b6b2c249fd88463e9025bfd58f757bd390b37dd2531340a086acf9a0b390bc",
  "docs/releases/8.4.0.md": "5e89e9ec4f7e7358656499d2f6d79c4060635c6af72cf191d986ae31e3f7ff6a",
  "docs/releases/8.4.1.md": "6f496db221a3d69921d57c888b6effdb2b4b673ba23b1d7a2e153504a35464ac",
  "docs/releases/8.4.2.md": "05333a365d33c8ea5a92bb266cd4727873e54ff30d3d25bcbc74d0a53fc186c4",
  "docs/releases/8.4.3.md": "1a569689a471cfc4224e19ab23fa8781d796019d6ed777abb10b80f51947daf6",
  "docs/releases/8.4.4.md": "bca2e02011ca57281c07823c183f6d6f3583292afd619f66b19dcc01db58986c",
  "docs/releases/8.4.5.md": "15e1477ca49e7b1c4733ddcc0b9a14da9feea63152f2696dffce967ea0e2cd36",
  "docs/releases/8.5.0.md": "7cc09c8bfdb096eb7a1a231f3d5a78e07d7d549e2314f0026b7a01ccaa138196",
  "docs/releases/8.5.1.md": "0e0707023e94158d9b516a269bcf719df7d846fb5732782a1e1cda25c7190bd8",
  "docs/releases/8.6.0-hotfix-node20.md": "dc104f18050f4571a5c2f7da9dbc44cbb44772dc5cc1c69d49fa5c65b6967be8",
  "docs/releases/8.6.0.md": "db80051045e4a1d42ba9948843e67ae3397608292f5607e22cc7e75f9908f251",
  "docs/releases/8.6.1.md": "27af7835f09f2df6cb7941de63e8a842373b3abf9777a903e3ee283db79b0159",
  "docs/releases/8.7.0.md": "65ba21dcc8d492a2978d0f67f7500d8d07bead32e1eab5b93d07f587bdbba77e",
  "docs/releases/8.8.0.md": "13ae50a4f1a8def7e1ca2bb4b2153f280e91f46aef30573f4b7f0e9f01131f20",
  "docs/releases/8.8.1.md": "73109ffba8f91baab420e5f63f80089620320892c730a7b81ab496d8823db604",
  "docs/releases/8.9.0.md": "af2e5524804b88673646944f321fd9a85c857ac20d9599963214e94f5f5e7d67",
  "docs/retired-tests/finance_carry_repair_v814_test.py.txt": "f68a7079a7e1d9ec075345170e0ad9668b6d3988768009b2046822c6e418932d",
  "docs/retired-tests/v8-0-14-finance-carry.test.js.txt": "2aaa5762474ea2ebdae0dc3c4975b6ea5b93c7754b231851ea6f0390011ebb45",
  "docs/retired-tests/v8-0-9-detail-finance.test.js.txt": "694c481b04f5d348bbd60e511ffbe2f242b4eaa5727941441d6895d2d893ba8f",
  "scripts/backup-sqlite-before-pluggy812.js": "6ca68a56d243f8c1c9dfb6614178b9d6583a7261db134c587f095380660c5059",
  "scripts/backup-sqlite-before-pluggy814.js": "65fa95c7507203837464ba80f0a1558e663ac65cec9712fa46192be2d527859a",
  "scripts/backup-sqlite-before-pluggy8141.js": "7a202aed71692f2ce054098c00528ec56d2f8586df969c8e3ab5a48ab54eda9e",
  "scripts/backup-sqlite-before-pluggy8142.js": "2a86385cd8ea691d8e7641de9c595ba05fb515071c834419ac9794587880f9ff",
  "scripts/backup-sqlite-before-pluggy8145.js": "9b0a3b8f41a69b110e1b825add757269a29a2b4899150fa27257a02de0170a5c",
  "scripts/backup-sqlite-before-pluggy8150.js": "0cea6693cccca4b2fbb964a81f9006be0edeba9442ce356bbd9dfe79449d5c2f",
  "scripts/cleanup-preprod.js": "11ebd441814dfea749bbf21dd55664f5f9e1ad86aa88cb9202019f1d641cf0a8",
  "scripts/diagnose-month-841.py": "cbde2b19079caa94dff5f42b436d430d09d516063fe8b272f85ab9e3133ca413",
  "scripts/diagnose-share-projections-837.py": "4ffc13b313bd8159f5ea0f18b5a3d1488121c67444689a3e6ba9572e4a083bd4",
  "scripts/install-preprod-8.10.0.sh": "389976e10cdcecad8a8c02b33867733ac79f559bd323b7f5a37eb7e4ba43e4f6",
  "scripts/install-preprod-8.10.1.sh": "297b47d4795d0a2c4534f54e4182fccb284d8509bd313e19052818f697d1fd9e",
  "scripts/install-preprod-8.13.2.sh": "a5da36046aac5ad11712a3c2632f4530066a42f7d2dabd431a36b8497c96f022",
  "scripts/install-preprod-8.14.0.sh": "8267d5798bdbbb86d338a2312fbf9c97fdb334109c3cd946eab6d51713f1408e",
  "scripts/install-preprod-8.14.1.sh": "50b0495df9775147c5f6da424884dac14a18941653afd688274d727a8f380fe8",
  "scripts/install-preprod-8.14.2.sh": "d8bccc28e602ec63ca03963959447f684ca7c75f638040e095981aeb7752659c",
  "scripts/install-preprod-8.14.3.sh": "b10119383d868e2b7054be516425be09a00ad9de86227de81941189bbc5e3fb2",
  "scripts/install-preprod-8.14.4.sh": "5b432e4c28e401ff8bd2c0d5c616e820ada17bb4d3ee368c7a60b959965203b6",
  "scripts/install-preprod-8.14.5.sh": "63583de289a27fbbb20e0ea15460813638454d3c4b6f869526c67f311d49792c",
  "scripts/install-preprod-8.14.6.sh": "9e9d1f83927e5de5a3027b81f4bbc90fde823efb0263c7ff4c889010409fc0c0",
  "scripts/install-preprod-8.15.0.sh": "6816ca4bf34a74be53c7436dce132b64fcc3ff3b0a4e1f7b8cf5558a4ca95f92",
  "scripts/install-preprod-8.4.5.sh": "da4f816ba5b79061555d056d4ed54addd6b27edb060b381087d37edb01190710",
  "scripts/install-preprod-8.5.0.sh": "65a0aa4cde68966e4d392b707000fe1c504b6612722086c9eda3fce6fbf3b2c9",
  "scripts/install-preprod-8.5.1.sh": "4cc29060358788ff6ca79ccdecb463061bea9e54eff7f39ca74550be8e693fb2",
  "scripts/install-preprod-8.6.1.sh": "d741c3701b22c547c9222669973de007e78658c82f31e8bddd9e7bf6cbd5ab12",
  "scripts/install-preprod-8.7.0.sh": "344fc2b9a27c864c179ba9cd17a14f92fcb4bbda8c6fd1af42651750b5139788",
  "scripts/install-preprod-8.8.0.sh": "ef5d0917a94937dbd267453c518c9b9da1f29286ce033d619006db8687fa50f5",
  "scripts/install-preprod-8.8.1.sh": "d66deb61d070714d8504cb67fa5c26ce61812db173bf4815abd0a28c56d8264e",
  "scripts/preprod-upgrade.sh": "9c2e62243ecebbc9239bcb3d5ade7c1c26690547850384c89cc477f2f5a79691",
  "scripts/preview-detach-share-838.py": "6b92032b81ae101fc9cd5ab6f4fe825343f589f9e6e11ce57a4e2e2634f774cc",
  "scripts/remove-ollama-8.10.0.sh": "02bd4053ab5abee1874fe68953b3705ebf88e1d9f8ea6bbf537f3eaa2999ba17",
  "scripts/remove-ollama-8.10.1.sh": "e5c40f7cf888e661e0e2709099233572d06e30bbdcf0257dfdc9f6c495b42ca5",
  "scripts/remove-retired-finance-files-8.1.5.py": "4f1af55231dc8ee85b92f80d4619d0a7143ca9a00c4ff08f5ad85843e5f1e162",
  "scripts/remove-v7-legacy-automation.js": "a7622e76eadc9766a39d5c5cbf0a7e888df16e66f2dc0496ed2e739e2dd1ac84",
  "scripts/restore-local-payments.py": "bab6acc2bfeddbf8d134ad2829c5a08e84763a2aee03f0dc0f3dd8f8592999f5",
  "scripts/retire-monthly-finances-preprod.py": "e73303578535aeeb36908bd370a74e5b55ea3c39f89336689e6530350cb9626f",
  "tests/finance/v8-1-5-preprod-cleanup.test.py": "3bc6a4b9b4e9796b594dba008461c2472afe3111ff46a8de87209fe0a64251aa",
  "tests/sharing/test_diagnose_share_837.py": "953dc8330bec885d096336158de321a0f461bccbf60938fb4e957b70d6e5047f",
  "tests/sharing/test_preview_detach_838.py": "b0d6ef553e1f53976e73cafdd971d16ce6234690de82233a066dcdbc2227d6ac",
  "tests/ui/v5-2-1-month-filter-picklists.test.js": "0f839bab5a7c7fd470da195a9fd2ee233165da4889482db326d4f8dde0c38be7",
  "tests/ui/v5-2-polish.test.js": "943a2bdab07b036623246a9eb5a79908e869670fc41e275bd355f03c866ea708",
  "tests/ui/v5-5-content-cleanup.test.js": "816eb5662eadb104f7f70ae327662ad6c956da05de87244e8bee3e2b92e2ef83",
  "tests/ui/v5-7-1-card-grid-density.test.js": "465fc3ea6893b9e42e993e982d20fa88856c778f16bca7d4dd0ab65a4049f8db",
  "tests/ui/v5-7-2-card-face-layout.test.js": "3c420702def0c0396aa0ff52aa996ff5131c7c806258603738fd8a51aa2c7cb8",
  "tests/ui/v6-0-1-desktop-polish.test.js": "ade3095cc1a4d7f54711964d6ee38e9f1f0b121ee255f5a66b68b230f6613476",
  "tests/ui/v6-1-consolidated-followup.test.js": "8f4f01aa4fc0fb9c71ad6922c3bbae5a839464c83066231a839916c4b528a2ef",
  "tests/ui/v6-1-navigation-installments.test.js": "359564ad2d27caeb5a9f682a53739e970dbf23bc39bc69c1b68ddd88bdf8156e",
  "tests/ui/v6-2-1-summary-share-participants.test.js": "5077e48ff4eb6b539e29426854550840d174b7bbe03d12c1f7db2c133413c6af",
  "tests/ui/v6-2-2-summary-participants-photo-upload.test.js": "0b02285ab72f8b56d5ee94835f7cb61524e9d625c051f6d882feadfab5c9feb5",
  "tests/ui/v6-2-analytics-rebrand.test.js": "317f62c404de59a5f1253a04767453c2a04548b40877ec6c53eb720c2f3fc379",
  "tests/ui/v7-0-1-navigation-cards-terminology.test.js": "4d4cf8fcfd39a042bc775379830c9f939d4e000587b266eca4fdc01e89708b7c",
  "tests/ui/v7-1-summary-navigation-categories.test.js": "f440c298fbf64f03041838e2659124435ceb2fbe482a9e50328515f755dba0ef",
  "tests/ui/v7-10-attention-polish.test.js": "49efa255df2e41c807b3e94965619d9685107978d31465748e0a6d8983e979ac",
  "tests/ui/v7-12-1-modal-settings-polish.test.js": "75a3df0c6dc1650a5dfb2ff1b7bcb42bb6b79d535c822d93b3c66dbfccca9669",
  "tests/ui/v7-12-2-settings-stack-modal-parity.test.js": "cc539cd61e8d3b244afd55daab75782630bed3a83e161ee889ff84d57fba09f9",
  "tests/ui/v7-12-3-settings-refinements.test.js": "bb0d0b8729ffb7609b8eaa121d7c2ce66b6b91af91dae228785029fcb41379d5",
  "tests/ui/v7-12-4-mobile-purchase-filters.test.js": "b4bfa3b9c5d007f796c48d278cd403c955a4d823291b9bbecf35d7ba61c38092",
  "tests/ui/v7-12-5-mobile-pluggy-alignment.test.js": "57beb41f147171a703de237f8687a53b3ab25360f233de08d08be4bb4091c938",
  "tests/ui/v7-12-category-settings-picklists.test.js": "ba8920d004208ba0e9aca4741c77cd889bf29008e19a52cdc529a1f93bab6c6b",
  "tests/ui/v7-14-1-bank-account-polish.test.js": "2beee08dcdc2063bfbfa9ba48419929b27277c820f6f7c88e042217e2d546885",
  "tests/ui/v7-14-2-bank-account-financial-position.test.js": "f6f8eb3d96d7f200ca7c27021d5e95f62e75b9f2be8b646672ab0302d3672d88",
  "tests/ui/v7-14-3-bank-account-scope-polish.test.js": "33bd2fde54f87c6e237fc29ddcba1f4151d838e8613cb02d87422a34000a458d",
  "tests/ui/v7-14-5-consolidated-polish.test.js": "0b69d5f0ee4086613818e1a8a68ae03af90e2ade4040336aad801940364d62c3",
  "tests/ui/v7-14-bank-account-ui.test.js": "0ce6950b1c7ed38317686b7f6fb732a2092d435d45afb4bb42e08c22a33d6f22",
  "tests/ui/v7-16-1-bank-account-reference-hotfix.test.js": "20980613634058da9ce1e07a3c35383537608ed3434ce189e510658a6570656e",
  "tests/ui/v7-16-visual-consolidation.test.js": "66f101b94017af6e110e249a9e54f10969fa1529bf4b2528e0297d5dbf129cda",
  "tests/ui/v7-2-1-mobile-home-finance.test.js": "509aded6e15f093357181dc039a884a6993ede625edc42db4b63f9a000a43876",
  "tests/ui/v7-2-mobile-pwa-professional.test.js": "64450608a45991d9a4180c8eee53f0aac424597bc51344af5e3a773708f80bbc",
  "tests/ui/v7-3-1-desktop-mobile-polish.test.js": "722dcac4f242d7d20beaa2205cdc3f21e477182e454d41cd9ebcfdd64a247254",
  "tests/ui/v7-3-2-theme-consolidation.test.js": "fa069f41c52f5ff34304874301ea6d35b5234bda60b3623736b624afb7907c75",
  "tests/ui/v7-3-3-polish-passkey.test.js": "d5ef34db301d25a1525337d34019cda3d2d23644437eb36441bf54c41e83115f",
  "tests/ui/v7-3-full-rebrand.test.js": "fa5c6b951e758412cc377191ccebb539aa16fe9bfad2ffa5c189aec3d31b3c28",
  "tests/ui/v7-4-1-summary-mobile-alignment.test.js": "fe470fa2aa69247ca7b2f634e5adbb7165b926f04a073a8869ba5f7ebb1ede55",
  "tests/ui/v7-4-2-whatsapp-mobile-actions.test.js": "30a5ce331b6ebff39d059961769de8ff0f4aeb8b270cebf0f819d6726beddedb",
  "tests/ui/v7-5-device-layout.test.js": "4ea760e560e2bb6d836b4a68e7c2e1174411d60c9f5bcb7574c998b489de4605",
  "tests/ui/v7-6-1-homologation-polish.test.js": "50bab875aff6b8341bfb91ffd8f3cf09f002e67a46fa5b22c32c421c48245563",
  "tests/ui/v7-6-2-homologation-polish.test.js": "c9437c0e4fffa3916f6e0f840b63305ea4d9e7a83355911a085817c631f1c848",
  "tests/ui/v7-6-3-summary-name-polish.test.js": "48865104cf473b3f6c6946041920b07d312bd8b1b2c9bdb8b5279738ba8b307d",
  "tests/ui/v7-6-unified-design-system.test.js": "7da467e6f5f1f5db5f3e6bf4f1b0acd479a3b5945b0210ac51423f91f2877780",
  "tests/ui/v7-7-month-navigation.test.js": "1a9fb484dfa6d134b7c64cf04ad1c68d6da6ebdda2b96eaaebef44c355b4e420",
  "tests/ui/v7-8-installment-finance-polish.test.js": "4ceae27266116776a76243dd94a873f765d87c1710b116fcc75f6e12c878c8a5",
  "tests/ui/v8-0-20-month-polish.test.js": "aff577844d85934bb0f4737de74c30494dee6b252443f7e74aa0f6c960efcb7d",
  "tests/ui/v8-0-24-analytics-redesign.test.js": "aa8e2f9f1a83e588edd30bf0506f3bfc323357d5ec33df195b0d702972757e9a",
  "tests/ui/v8-0-28-people-social.test.js": "dcfdddecd1cefbf7dfcd0f18f31a4d1928d1f226d61ed0aa1f84d6954ef0524c",
  "tests/ui/v8-0-29-people-inline-photo.test.js": "c715e393bfecb778b54479b56be1aea0fe54dbf06713959ab46ed8dab0d5a5bb",
  "tests/ui/v8-0-30-mobile-global-purchase.test.js": "260676c7e487e85c28f1e770e6541c5809f57b9cd213d66532a3e8916f5afd1c",
  "tests/ui/v8-0-34-mobile-shell-polish.test.js": "d1e33821fc2c44018debefa2fd38707e13a4b0f2b36283005445c83853274225",
  "tests/ui/v8-0-35-global-rich-select.test.js": "aec2c51404533c46bd27597412b6fee11e2f8f7b362e6e48ca0497596bd0dfa6",
  "tests/ui/v8-0-40-pluggy-prototype-complete.test.js": "136f67743ce5dc85e8eaf5ab2a1f0aa561485ff7cb2c9cdda0d98174f6be7caf",
  "tests/ui/v8-0-41-pluggy-tabs-compact.test.js": "388b7c75acec9496469d051a3726b85defdb664ad6ce52a9eaed094aedb0c2ee",
  "tests/ui/v8-0-42-pluggy-cards-geometry.test.js": "3da9841f1e528a02fd7ab0a368249032e270ac89aaa901e1ce2c0197c5433b97",
  "tests/ui/v8-0-43-pluggy-tab-fragments.test.js": "b0e7cd4953895a2ca03d1bfb419f058a19df186e3e5e025fa2db5bd4b1787486",
  "tests/ui/v8-0-44-pluggy-auto-import.test.js": "16695e6ba1b82a9891b7c3d07f1050f44a5809a75c03a64f7021db11450bd790",
  "tests/ui/v8-0-45-import-rich-picklists.test.js": "9372e1153a625246fefeba629d14543972e506e7f4bed3c5cc2ebaeb15e82058",
  "tests/ui/v8-0-46-pluggy-search-filters.test.js": "334d221a2075c1a7d92328c21f5ec98008d1f3b1072641349854bce1a36e52d5",
  "tests/ui/v8-0-47-pluggy-mobile-section-sync.test.js": "0aed68b7fa2fd36a0d7575cc85c5dc4a0f41724902d8e05e128e85da342cdca8",
  "tests/ui/v8-0-49-settings-social.test.js": "a6f923a6eb64987f3d94e77e0f3cb79668ff306faca739deb8b2b6619b86cf38",
  "tests/ui/v8-0-5-summary-pending.test.js": "cd323e1ebdda0415f8ff5cee1cd46aa9905f53015df2a74f282d98364f5cd2ac",
  "tests/ui/v8-0-51-settings-fidelity.test.js": "0411303f6c0996da2656dd2af2cd8e29e57d79f58a37ea061c38d972a9e9ebe8",
  "tests/ui/v8-0-52-settings-refinements.test.js": "9dfcf80b4eacefc0ac72d1786a33f5cc6204f9d0f6fd3eaaccb99698985e252b",
  "tests/ui/v8-0-53-settings-alignment-pix.test.js": "a5854f0ae6eb8a42eed5f8f68103cac387f24fb77be12387640ad06cfb86b264",
  "tests/ui/v8-0-55-admin-prototype.test.js": "1ec0fca62f080be71f4c0586a266c5744904c3ff3940d5bae2f4a09683f20a11",
  "tests/ui/v8-0-57-admin-messages-polish.test.js": "70fa4f395682ee2dcc0fa82de3ab8e268ac40b58a3f85f7b2cfb08ea2546000f",
  "tests/ui/v8-0-6-summary-mobile-visual.test.js": "dff53395d8e3df81966b8a32791175639df93bb2932ea9f44b3b7bf8e01c3457",
  "tests/ui/v8-0-7-summary-mobile-vertical-center.test.js": "6cbca66ae75eebbf0819eeefeb254bb2b5291173c4dc16232a5289ea506d6b4e",
  "tests/ui/v8-0-71-month-mobile-compact.test.js": "a90869f0a7435732445c99697eb602f451fa3e71368c1a83736dcdff74b865cf",
  "tests/ui/v8-0-8-summary-payment-actions.test.js": "d0dbf0b46430ef77d1d4826cb1e4c6f184f18e57390630ac3056156198f7324f",
  "tests/ui/v8-10-1-admin-ai.test.js": "f4335bcaab6dc598ce9634ef476397b06179c05b6f2a30faf5e6d5fc42d90318",
  "tests/ui/v8-6-1-acertta-pwa.test.js": "79057a1efea94f9f13c3c13a53b14fd3d7051b9a55145b88e03b42048b0b3c93",
  "{8971B2D7-2428-4D8B-BFA5-3AF32338C98C}.png": "dfdfd0c5a37c68b0cf92df57b91c4027843481879859a14914f6bb1274d5708a"
}

def _blocked(message: str) -> None:
    raise RuntimeError("BLOQUEADO: " + message)


def _inside_root(relative: str) -> pathlib.Path:
    normalized = pathlib.PurePosixPath(relative)
    parts = normalized.parts
    if not relative or relative.startswith("/") or ".." in parts or "\\" in relative:
        _blocked("caminho nao relativo: " + relative)
    first = parts[0]
    if first not in {"scripts", "docs", "tests"} and not (
        relative.startswith("DELETE_FILES_") or relative.startswith("{")
    ):
        _blocked("escopo nao permitido: " + relative)
    # Nunca remover dependencias, banco, dados pessoais, codigo de negocios ou assets.
    if first in {"src", "public", "views", "data", "node_modules", ".git"}:
        _blocked("arquivo operacional: " + relative)
    dest = ROOT / relative
    parent = dest.parent
    while parent != ROOT:
        if parent.is_symlink():
            _blocked("symlink no caminho: " + relative)
        parent = parent.parent
    if dest.is_symlink():
        _blocked("symlink no destino: " + relative)
    return dest


def _sha256(p: pathlib.Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def _matches_expected_hash_bytes(raw: bytes, expected_hash: str) -> bool:
    digest = lambda data: hashlib.sha256(data).hexdigest()
    if digest(raw) == expected_hash:
        return True
    # Git on Linux may normalize tracked text from CRLF in the source archive
    # to LF. Accept only the exact reverse transform, never arbitrary edits.
    if b"\r" not in raw and b"\n" in raw:
        return digest(raw.replace(b"\n", b"\r\n")) == expected_hash
    # Also support the opposite Git checkout rule for tracked text.
    if b"\r\n" in raw and raw.replace(b"\r\n", b"").find(b"\r") == -1:
        return digest(raw.replace(b"\r\n", b"\n")) == expected_hash
    return False


def _matches_expected_hash(path: pathlib.Path, expected_hash: str) -> bool:
    return _matches_expected_hash_bytes(path.read_bytes(), expected_hash)


def _check_project() -> None:
    try:
        pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
        lock = json.loads((ROOT / "package-lock.json").read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        _blocked("package/lock indisponivel ou invalido: " + str(e))
    if pkg.get("name") != "acerttapay-app" or pkg.get("version") not in {VERSION, "8.16.0", "8.16.1"}:
        _blocked("package.json de outra versao/projeto")
    actual_version = pkg["version"]
    if lock.get("version") != actual_version or lock.get("packages",{}).get("",{}).get("version") != actual_version:
        _blocked("package-lock.json nao corresponde a " + actual_version)


def _inspect() -> tuple[list[tuple[str,pathlib.Path,int]], list[str]]:
    present=[]
    problems=[]
    for relative, expected_hash in MANIFEST.items():
        path = _inside_root(relative)
        if not path.exists():
            continue
        if not path.is_file():
            problems.append(relative + " (nao e arquivo regular)")
            continue
        if not _matches_expected_hash(path, expected_hash):
            problems.append(relative + " (SHA-256 diferente, NAO excluir)")
            continue
        present.append((relative,path,path.stat().st_size))
    return present,problems


def _backup(files: list[tuple[str,pathlib.Path,int]]) -> pathlib.Path:
    folder=ROOT / "data" / "backups" / "repository-cleanup-v8152"
    folder.mkdir(parents=True, exist_ok=True)
    timestamp=datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    target=folder / ("arquivos_antes_limpeza_"+timestamp+"_"+str(os.getpid())+".zip")
    staging=target.with_suffix(".tmp")
    try:
        with zipfile.ZipFile(staging,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
            for relative,path,_ in files:
                if not _matches_expected_hash(path, MANIFEST[relative]):
                    _blocked("arquivo mudou durante backup: " + relative)
                z.write(path,relative)
            metadata={"version":VERSION,"created_at":timestamp,"kind":"repo-hygiene","hashes":{r:MANIFEST[r] for r,_,_ in files}}
            z.writestr("_MANIFESTO_LIMPEZA_8152.json",json.dumps(metadata,indent=2))
        with zipfile.ZipFile(staging) as z:
            if z.testzip() is not None:
                _blocked("falha de integridade no ZIP de backup")
        os.replace(staging,target)
    finally:
        if staging.exists():staging.unlink()
    return target


def _rollback(backup: pathlib.Path, deleted: list[str]) -> None:
    with zipfile.ZipFile(backup) as z:
        for relative in deleted:
            target = _inside_root(relative)
            if target.exists():continue
            target.parent.mkdir(parents=True,exist_ok=True)
            data=z.read(relative)
            if hashlib.sha256(data).hexdigest() != MANIFEST[relative] and not _matches_expected_hash_bytes(data, MANIFEST[relative]):
                _blocked("backup com hash divergente no rollback: "+relative)
            target.write_bytes(data)


def main() -> int:
    parser=argparse.ArgumentParser(description="AcerttaPay: limpeza conservadora versionada (dry-run padrao)")
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run",action="store_true",help="somente inspecionar (padrao)")
    mode.add_argument("--execute",action="store_true",help="limpar arquivos com backup e confirmacao")
    mode.add_argument("--assert-clean",action="store_true",help="falhar se algum arquivo retiravel ainda existir")
    parser.add_argument("--confirm",default="",help="precisa ser LIMPAR_8_15_2 para --execute")
    parser.add_argument("--list",action="store_true",help="listar caminhos afetados")
    args=parser.parse_args()
    _check_project()
    if args.execute and args.confirm!=CONFIRMATION:
        _blocked("execucao exige --confirm " + CONFIRMATION)
    files,problems=_inspect()
    if problems:
        for p in problems:print("DIVERGENTE:",p,file=sys.stderr)
        _blocked(f"{len(problems)} arquivo(s) alterados/nao regulares; nenhuma exclusao")
    sizes=sum(n for _,_,n in files)
    groups=Counter(r.split("/",1)[0] if "/" in r else "raiz" for r,_,_ in files)
    print(f"RETIRAVEIS: {len(files)} arquivo(s), {sizes} bytes; por area: {dict(sorted(groups.items()))}")
    if args.list:
        for r,_,n in files:print(f"  {n:9d} {r}")
    if args.assert_clean:
        if files:_blocked("arquivos historicos ainda presentes: " + str(len(files)))
        print("LIMPEZA_CONFERIDA_OK: nenhum arquivo historico listado permanece.")
        return 0
    if not args.execute:
        print("DRY_RUN_OK: nenhuma alteracao. Para executar: --execute --confirm LIMPAR_8_15_2")
        return 0
    if not files:
        print("NOOP_OK: arquivos ja foram removidos por Git ou execucao anterior. Nada alterado.")
        return 0
    backup=_backup(files)
    deleted=[]
    try:
        for relative,path,_ in files:
            if not path.is_file() or not _matches_expected_hash(path, MANIFEST[relative]):
                _blocked("arquivo mudou apos o backup: " + relative)
            path.unlink()
            deleted.append(relative)
    except Exception:
        _rollback(backup,deleted)
        print("ROLLBACK_TENTADO: arquivos restaurados de "+str(backup),file=sys.stderr)
        raise
    for relative,_,_ in reversed(files):
        parent=(ROOT/relative).parent
        while parent != ROOT and parent.name not in {"docs","scripts","tests"}:
            try:parent.rmdir()
            except OSError:break
            parent=parent.parent
    print(f"LIMPEZA_OK: removidos {len(files)} arquivo(s) com hashes conferidos.")
    print("BACKUP_ARQUIVOS:",backup)
    print("Sem operacoes SQL, sem acesso a banco, env, logs, uploads ou node_modules.")
    print("Revisar git status; para rollback utilizar o commit anterior ou o ZIP acima.")
    return 0


if __name__ == "__main__":
    try:sys.exit(main())
    except Exception as exc:
        print(str(exc),file=sys.stderr)
        sys.exit(1)
