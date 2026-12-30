import { application } from './app'
application().then(async (app) => {
  const port = Number(process.env.PORT || 3100)
  await app.listen(port, process.env.HOST || '127.0.0.1')
  console.log('ReqStack API http://127.0.0.1:' + port + '/docs')
})
